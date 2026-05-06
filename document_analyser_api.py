"""FastAPI server for the Mosadad Document Analyser pipeline (Step 1).

Separate app from vision_guardian_api.py — does NOT touch the Vision Guardian
surveillance backend. This service owns the AI Recovery File Builder endpoint:
classify a UAE motor recovery document and extract its critical fields using
OpenAI GPT-4o with structured outputs, then run the Normalize sub-step
(plates / dates / VINs) server-side.

Implements the brief's Step 1 requirements (Mosadad AI Recovery Brief, Use Case 1):
  Flow:               Upload → Classify → Detect Issuer → Extract → Normalize
  Critical (≥95%):    police_report_no · claim_no · plate · chassis_vin · invoice_amount
  High (≥85–90%):     accident_date · at_fault_insurer · fault_attribution
  Failure to avoid:   bilingual mishandling · misattributing at-fault data to the claimant
  Mosadad Standard:   granular K-V · click-to-source (bbox + page) · explicit confidence
                      · says "uncertain" not guesses · HiTL preserves edits + audit trail

Setup:
  pip install fastapi uvicorn python-multipart openai pymupdf python-dotenv
  cp .env.example .env       # then fill in OPENAI_API_KEY
  uvicorn document_analyser_api:app --host 0.0.0.0 --port 8001 --reload

The server auto-loads variables from a sibling `.env` file at startup. Real env
vars (e.g. set with `export`) take precedence over `.env` values.

Endpoints:
  GET  /health                            -> service + model + threshold info
  POST /api/document-analyser/process     -> multipart upload (file=...), returns JSON
"""
import asyncio
import base64
import json
import os
import re
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import fitz  # PyMuPDF — lightweight PDF→image, no system poppler dep
from openai import AsyncOpenAI


# Load .env from the same directory as this file. override=False means real
# env vars (set via `export` or systemd EnvironmentFile=) win over .env values,
# which is the convention dev tooling expects.
load_dotenv(dotenv_path=Path(__file__).with_name(".env"), override=False)


app = FastAPI(title="Mosadad Document Analyser API", version="0.2.0")

# CORS — defaults match the vision-guardian frontend dev ports.
_default_origins = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:8080",
    "http://localhost:8081",
    "http://localhost:8788",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8080",
    "http://127.0.0.1:8081",
    "http://127.0.0.1:8788",
]
_env_origins = os.environ.get("ALLOWED_ORIGINS")
_allow_origins = (
    [o.strip() for o in _env_origins.split(",") if o.strip()]
    if _env_origins is not None
    else _default_origins
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-Elapsed-Seconds", "X-Model"],
)

# Lazy-init: don't create the OpenAI client at import time so health-check works
# even without the API key set.
_client: AsyncOpenAI | None = None


def get_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        if not os.environ.get("OPENAI_API_KEY"):
            raise HTTPException(status_code=500, detail="OPENAI_API_KEY env var not set")
        _client = AsyncOpenAI()
    return _client


DEFAULT_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
MAX_PAGES = int(os.environ.get("MAX_PAGES", "10"))

# PoC accuracy targets from the brief, slide 6.
CRITICAL_THRESHOLD = float(os.environ.get("CRITICAL_THRESHOLD", "0.95"))  # >95%
HIGH_THRESHOLD = float(os.environ.get("HIGH_THRESHOLD", "0.85"))  # >85–90%

# Brief slide 6 — exact critical & high field names. Used to enforce known
# critical keys (model can't unilaterally promote/demote criticality) and to
# detect missing-mandatory-field warnings server-side.
CRITICAL_KEYS: set[str] = {
    "police_report_no",
    "claim_no",
    "plate",
    "chassis_vin",
    "invoice_amount",
}
HIGH_KEYS: set[str] = {
    "accident_date",
    "at_fault_insurer",
    "fault_attribution",
}

# What we expect each document KIND to plausibly contain — used to surface
# missing-critical-field warnings (we only flag missing for kinds where the
# field is naturally present; e.g., we don't expect invoice_amount on a Mulkiya).
EXPECTED_CRITICAL_PER_KIND: dict[str, set[str]] = {
    "police-report": {"police_report_no", "claim_no", "plate", "chassis_vin"},
    "mulkiya": {"plate", "chassis_vin"},
    "invoice": {"invoice_amount", "plate", "chassis_vin"},
    "policy": {"plate", "chassis_vin"},
    "claim-form": {"claim_no", "plate", "chassis_vin"},
    "emirates-id": set(),
    "other": set(),
}


# ───────────────────────── JSON schema (OpenAI strict mode) ─────────────────────────

# All properties are required (OpenAI strict mode rule). Optional values use
# nullable union types ("string"|"null", "array"|"null").

DOC_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "kind",
        "issuer",
        "language",
        "classification_confidence",
        "classification_reasoning",
        "fields",
        "validation_warnings",
        "invoice_line_items",
    ],
    "properties": {
        "kind": {
            "type": "string",
            "enum": [
                "police-report",
                "mulkiya",
                "invoice",
                "policy",
                "claim-form",
                "emirates-id",
                "other",
            ],
        },
        "issuer": {
            "type": "string",
            "enum": [
                "dubai-police",
                "saeed",
                "rafid",
                "moi",
                "rta",
                "insurer",
                "garage",
                "ica",
                "unknown",
            ],
        },
        "language": {"type": "string", "enum": ["en", "ar", "mixed"]},
        "classification_confidence": {"type": "number"},
        "classification_reasoning": {"type": "string"},
        # Step 2 needs to know which panels the invoice claims for cross-reference.
        # When kind=invoice: list every line-item description (parts + labour).
        # When kind!=invoice: return [] (always required by strict mode).
        "invoice_line_items": {
            "type": "array",
            "items": {"type": "string"},
        },
        # XAI: model-flagged content concerns the human handler should review
        # (e.g., "two different plates appear on this document"). Server-side
        # logic appends additional warnings (missing critical fields, etc.).
        "validation_warnings": {
            "type": "array",
            "items": {"type": "string"},
        },
        "fields": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "key",
                    "label_en",
                    "label_ar",
                    "value",
                    "value_normalized",
                    "confidence",
                    "page",
                    "bbox",
                    "is_critical",
                    "party",
                    "reasoning",
                ],
                "properties": {
                    "key": {"type": "string"},
                    "label_en": {"type": "string"},
                    "label_ar": {"type": "string"},
                    # Raw extracted value as it appears on the document.
                    "value": {"type": ["string", "null"]},
                    # Normalized form (VIN uppercase 17ch, ISO date, decimal amount, etc.).
                    # Server-side post-processing also runs and may overwrite this.
                    "value_normalized": {"type": ["string", "null"]},
                    "confidence": {"type": "number"},
                    "page": {"type": "integer"},
                    # Click-to-source bounding box, normalized to 0..1 of the page:
                    # [x0, y0, x1, y1]. Null when the model can't localize precisely.
                    "bbox": {
                        "type": ["array", "null"],
                        "items": {"type": "number"},
                    },
                    "is_critical": {"type": "boolean"},
                    # Failure-mode mitigation: every value-bearing field MUST
                    # be tagged with whose data it represents.
                    "party": {
                        "type": "string",
                        "enum": ["claimant", "at-fault", "neutral", "unknown"],
                    },
                    # XAI: short explanation when value is null or confidence
                    # is below threshold. May be null for high-confidence fields.
                    "reasoning": {"type": ["string", "null"]},
                },
            },
        },
    },
}


SYSTEM_PROMPT = """You are a UAE motor insurance recovery document analyst.
Your job: classify ONE supplied document and extract its key fields for an
inter-insurer recovery claim. Output STRICT JSON matching the supplied schema.

═════════════════════════════ DOCUMENT KINDS ═════════════════════════════
The `kind` taxonomy is INTERNATIONAL document TYPE (not bound to UAE):
  - police-report : ANY police / civil-defence / MOI / eGov accident report,
                    REGARDLESS OF COUNTRY (UAE, Bahrain, Saudi, Kuwait, etc.).
                    Cues: official seal, government letterhead, accident number,
                    "Accident Details", driver/vehicle tables, eyewitness statements.
  - mulkiya       : Vehicle Licence / Registration card (any GCC emirate).
                    Cues: plate number prominent, chassis grid layout, RTA/ADP brand.
  - invoice       : Garage / body-shop repair invoice.
                    Cues: line items, currency total (AED/SAR/QAR), garage/TRN header,
                    job card number, parts + labour breakdown.
  - policy        : Insurance policy schedule.
                    Cues: insurer brand, policy period (start/end dates), insured
                    vehicle table, premium / sum insured, policy number.
  - claim-form    : Insurer-issued claim notification form ONLY (not just a doc that
                    mentions a claim number). Look for "Claim Form" / "Notification of Loss"
                    / "First Notice of Loss" header issued BY an insurer.
  - emirates-id   : UAE Emirates ID card. (out-of-scope for recovery but classify if present)
  - other         : Anything that genuinely does not fit the above.

MULTI-DOCUMENT PDF HANDLING:
If the supplied PDF contains MULTIPLE document types stitched together (e.g.,
police report on pages 1–5 + Mulkiya on page 6 + invoice on page 7), pick
the DOMINANT kind by page count. Tie-breaker priority:
  police-report > mulkiya > invoice > policy > claim-form > other.
Set classification_reasoning to mention the secondary docs you saw.

NEVER return kind="other" if ANY page in the PDF is a recognisable
police-report / mulkiya / invoice / policy / claim-form / emirates-id.
"other" is reserved for documents that genuinely fit NONE of those types
(e.g., generic correspondence, unrelated PDFs).

DO NOT return "claim-form" or "other" just because the bundle has mixed content.
DO NOT lower the kind to "other" just because the country isn't UAE — kind is
about document TYPE, not jurisdiction.

═════════════════════════════ ISSUER DETECTION ═════════════════════════════
Look at letterhead / logos / seals / number formats.
  - dubai-police : "Government of Dubai · Police" or شرطة دبي seal.
                   Report numbers often "PR-NNNNN-YYYY".
  - saeed        : "Saeed" service brand (Dubai accident-reporting kiosks).
  - rafid        : "Rafid" branding (Dubai traffic-accident service operated separately
                   from Dubai Police; do NOT confuse with Dubai Police).
  - moi          : Ministry of Interior (UAE federal). MOI logo / Arabic وزارة الداخلية.
  - rta          : Roads & Transport Authority (Mulkiya issuer in Dubai).
  - ica          : Identity & Citizenship Authority (Emirates ID).
  - insurer      : Any insurance company letterhead (Salama, Oman Insurance, AXA, etc.).
  - garage       : Body-shop / service-centre header (Al-Futtaim, AG MMC, etc.).
  - unknown      : Issuer cannot be determined OR the document is from outside the UAE
                   (Bahrain eGov, Saudi MOI, Qatar reports, etc.) — return "unknown"
                   honestly rather than guessing one of the UAE-specific labels.
DO NOT default to "dubai-police" if you only see a generic government letterhead;
prefer "moi" or "unknown" if the brand is unclear.

═════════════════════════════ FIELDS TO EXTRACT ═════════════════════════════
CRITICAL (set is_critical=true; ≥95% accuracy target — be honest about confidence):
  - police_report_no : Unique accident report number (e.g., "PR-98221-2026", "202519435").
                       Found on POLICE REPORTS only. Set null on Mulkiyas/invoices/policies.
  - claim_no         : Insurer claim REFERENCE (e.g., "CL-2026-9610", "CL-2026-3320").
                       Issued BY an insurer to track a claim. NOT the police_report_no.
                       NOT a policy number. NOT a "case number" on a police report.
                       Found on insurer documents (claim forms, recovery letters) AND on
                       garage invoices that quote it as "Claim Ref:" / "Claim No:".
                       If no insurer claim reference is visible, return null.
  - plate            : Vehicle plate of the CLAIMANT vehicle.
                       FORMAT: "{Emirate} {Letter} {Number}" e.g. "Dubai R 23032".
                       ON A MULKIYA: the plate appears as a STYLIZED LICENCE PLATE PANEL
                       (often colored, with the emirate name on top + letter + digits) AND
                       ALSO as a text field labelled "Plate Number" / "Plate No.".
                       Always extract the text form; the plate panel exists on EVERY
                       Mulkiya — if you don't see one, the doc is not a Mulkiya.
  - chassis_vin      : Chassis / VIN of the CLAIMANT vehicle (17 alphanumeric chars).
  - invoice_amount   : Total invoice amount (numeric only in value_normalized, no currency).
                       Look for "TOTAL DUE", "Grand Total", "Net Total" — typically the
                       largest figure on a tax invoice.
                       ─── HARD RULE ───
                       `invoice_amount` is the GARAGE TOTAL DUE on a TAX INVOICE only.
                       NEVER extract "Premium Amount", "Sum Insured Value", "Annual
                       Premium", "Deductible", or any policy-related figure as
                       invoice_amount. On any document where kind != "invoice", if you
                       cannot find a TAX INVOICE TOTAL, return invoice_amount with
                       value=null, confidence=0.5, and reasoning="Field belongs to a tax
                       invoice; this document is a {kind}." Premium amounts are NOT
                       invoice amounts — they are completely unrelated figures.

HIGH-ACCURACY (is_critical=false; ≥85–90% target):
  - accident_date    : Date of accident (ISO 8601 in value_normalized).
  - at_fault_insurer : Insurer of the AT-FAULT party (the OTHER party, not the claimant).
                       Found on police reports and invoice "Notes" sections.
  - fault_attribution: Who is at fault (e.g., "Other party 100%", "Shared 50/50").

OPTIONAL (extract when clearly present):
  registered_owner, garage_name, accident_location, owner_name, expiry_date.

ALWAYS EXTRACT WHEN VISIBLE (treat as REQUIRED for kind=claim-form / recovery letters):
  - policy_no         : Insurance policy number, e.g. "13/VA/911019550/0/0".
                        Found under "Our Insured's Details > Policy Number".
                        Tag party=claimant.
  - vehicle_make      : e.g. "MITSUBISHI", "TOYOTA", "INFINITY".
                        Found under "Our Insured's Details > Vehicle Details".
                        Tag party=claimant.
  - vehicle_model     : e.g. "PAJERO", "RAV4", "GOLF".
  - vehicle_year      : e.g. "2017", "2021".
  - claimant_insurer  : The SENDER of the recovery letter — the insurer
                        demanding recovery. Found at the LETTERHEAD (top-of-page
                        company name) and/or the signature block (e.g. "AXA
                        Motor Claims" at the bottom).
                        Tag party=claimant.
  - insured_name      : The named insured / customer / beneficiary if explicitly
                        listed (e.g. "Insured Name: ABDUL RAHMAN AHMED" on
                        settlement letters). On recovery letters this is often
                        absent — return null with reasoning.
                        Tag party=claimant.

═════════════════════════════ RECOVERY LETTER LAYOUT (CRITICAL) ═════════════════════════════
UAE recovery letters follow a STANDARD two-section layout. Read it carefully:

  ┌──────────────────────────────────────────────────────────────────┐
  │ <CLAIMANT INSURER LETTERHEAD>           ← claimant_insurer       │
  │   Date: ...                                                       │
  │ Subject: Recovery Letter                                          │
  │ References: <addressee = AT-FAULT INSURER>  ← at_fault_insurer   │
  │                                                                   │
  │ Our Insured's Details:                  ← THESE ARE THE CLAIMANT │
  │   Policy Number   13/VA/911012386/0/0   → policy_no              │
  │   Vehicle Details MITSUBISHI            → vehicle_make           │
  │                   PAJERO                → vehicle_model          │
  │                   DF397815              → chassis_vin            │
  │   Plate No        52073                 → plate (party=claimant) │
  │   Year            2017                  → vehicle_year           │
  │   Date of Accident 14/09/2022           → accident_date          │
  │                                                                   │
  │ Your Insured's Details:                 ← THESE ARE THE AT-FAULT │
  │   <number / policy / etc.>              → IGNORE for plate/      │
  │                                            chassis. NEVER use    │
  │                                            these as the claimant │
  │                                            plate. Tag party=     │
  │                                            at-fault if extracted │
  │                                            at all.               │
  │                                                                   │
  │ Net Amount to be Recovered: AED 800.00  → invoice_amount         │
  └──────────────────────────────────────────────────────────────────┘

THE #1 MISTAKE: grabbing a number from the "Your Insured's Details" block and
labeling it as the claimant's plate. The numbers in that block belong to the
at-fault party. The CLAIMANT'S plate is in the "Our Insured's Details" block,
typically labelled "Plate No" with a 4-6 digit number.

═════════════════════════════ PARTY DISTINCTION (THE #1 FAILURE MODE) ═════════════════════════════
The brief's top failure mode is "misattributing at-fault vehicle data to the claimant".
EVERY field MUST be tagged with party:
  - claimant : the party making the recovery claim (their own plate, chassis, insurer, owner)
  - at-fault : the other party (their plate, chassis, insurer)
  - neutral  : not party-specific (accident_date, accident_location, police_report_no, garage_name)
  - unknown  : you cannot tell which party
If the document shows BOTH parties' plates and you can't tell which is which (no clear
"first party" / "second party" labelling), set value=null, party="unknown",
confidence ≤ 0.5, and set reasoning to explain the ambiguity. NEVER guess attribution.

═════════════════════════════ NORMALIZATION (the brief's last sub-step) ═════════════════════════════
For each field, set value to the EXACT raw text from the document, then set
value_normalized to the canonicalised form:
  - chassis_vin       : value_normalized = uppercase, no spaces/hyphens, exactly 17 chars
                        from the alphabet [A-HJ-NPR-Z0-9] (no I, O, Q allowed in VINs).
                        SANITY CHECK: the first 3 chars are the WMI (World Manufacturer
                        Identifier). Common UAE WMIs:
                          WVW  = Volkswagen      WDD/WDB = Mercedes-Benz
                          WAU  = Audi            WBA/WBS = BMW
                          JTH  = Toyota/Lexus    JTD/JTE = Toyota
                          JN1  = Nissan          KMH = Hyundai
                          5YJ  = Tesla           5LM = Lincoln
                          1HG  = Honda           MAJ = Ford
                        If your reading starts with an UNCOMMON / NON-EXISTENT WMI
                        (e.g. "WWV" — no real manufacturer uses this), you have
                        almost certainly mis-read the first character. Re-examine
                        the photo carefully and lower confidence to ≤ 0.85.
  - plate             : value_normalized = "{Emirate} {Code} {Number}" e.g. "Dubai R 23032".
  - accident_date     : value_normalized = "YYYY-MM-DD" (ISO 8601).
  - expiry_date       : same.
  - invoice_amount    : value_normalized = numeric with 2 decimals, no currency
                        e.g. "18420.00". (Currency is always AED for this pipeline.)
  - All others        : value_normalized = trimmed value (or null if value is null).
If you can't normalize cleanly, set value_normalized=null and add a validation_warning.

═════════════════════════════ XAI (explainable AI) ═════════════════════════════
For every field with confidence < 0.85 OR value=null, set reasoning to a SHORT
(≤ 150 char) explanation of WHY:
  - "Stamp obscured the last digit"
  - "Field not present on the supplied pages"
  - "Two different plates appear; cannot determine which is the claimant"
For high-confidence values, reasoning may be null.

═════════════════════════════ VALIDATION_WARNINGS (doc level) ═════════════════════════════
List concrete content-aware concerns the human handler should review:
  - "Two different plates appear on this document; ambiguous"
  - "Chassis VIN extracted has only 16 characters"
  - "Document is poorly scanned; OCR confidence is low"
Empty array if nothing to flag. (Server-side logic separately appends missing-mandatory
warnings — you don't need to flag those.)

═════════════════════════════ INVOICE_LINE_ITEMS (doc level) ═════════════════════════════
Populate invoice_line_items with the description of EVERY repair line item —
both parts and labour — exactly as written on ANY invoice page in the supplied PDF,
EVEN IF the dominant kind is not "invoice". Multi-doc bundles often contain a
police report PLUS a Mulkiya PLUS an invoice; the dominant kind might be
"police-report" but the invoice items must STILL be extracted because Step 2
needs them for cross-reference.

Examples (extract VERBATIM from the invoice):
  ["Front bumper assembly — VW ID.4",
   "Left front fender (sage green)",
   "Body labour — 18 hours @ AED 220",
   "Paint, primer, clear-coat — 4 panels"]

This list is CRITICAL: Step 2 (Visual Damage) cross-references each item against
the actual visible damage in photos. If you miss a line item here, Step 2 cannot
detect over-claiming. Empty array [] is ONLY acceptable when the supplied
document genuinely contains no invoice page anywhere.

═════════════════════════════ NON-NEGOTIABLE RULES ═════════════════════════════
1. NEVER guess. Unreadable / absent → value=null (NOT empty string ""),
   confidence ≤ 0.5, reasoning explains why.
2. NEVER return value as an empty string. Use null instead.
3. NEVER mix claimant and at-fault. Tag party explicitly on every field.
4. Bilingual: prefer Arabic for names (preserve script in value); English for numbers.
5. Confidence is your honest probability the value is exactly correct. Be conservative.
6. bbox is OPTIONAL — set to null if you cannot localize precisely. Coordinates are
   normalized to the page (0..1) as [x0, y0, x1, y1] with origin at top-left.
7. Output JSON exactly matching the schema. The runtime rejects anything else.
"""


# ───────────────────────── Normalization helpers (the "Normalize" sub-step) ─────────────────────────

# VIN: standard 17-char vehicle identification number; excludes I/O/Q to prevent confusion.
_VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
_VIN_CLEAN_RE = re.compile(r"[\s\-‏‎]")


def normalize_vin(raw: str | None) -> str | None:
    if not raw:
        return None
    candidate = _VIN_CLEAN_RE.sub("", raw).upper()
    if _VIN_RE.match(candidate):
        return candidate
    return None  # downstream code surfaces this via validation_warnings


# Common WMI (first 3 chars of a VIN) — NOT exhaustive; just a sanity-check
# allowlist. Anything outside this set is flagged for human review.
KNOWN_WMI_PREFIXES: set[str] = {
    "WVW", "WV1", "WV2",                       # Volkswagen
    "WDD", "WDB", "WDC", "WDF", "4JG",         # Mercedes-Benz
    "WAU", "WA1", "TRU",                       # Audi
    "WBA", "WBS", "WBY", "5UX", "5YM",         # BMW
    "JTH", "JTD", "JTE", "JTG", "JTM", "JTN",  # Toyota / Lexus
    "JN1", "JN6", "JN8", "1N4", "1N6",         # Nissan / Infiniti
    "KMH", "KM8", "KMF",                       # Hyundai
    "KNA", "KND", "U5Y", "5XY",                # Kia
    "5YJ", "7SA",                              # Tesla
    "5LM", "1LN", "5LN",                       # Lincoln
    "1HG", "JHM", "5FN", "2HG",                # Honda
    "MAJ", "1FA", "1FT", "1FM", "WF0",         # Ford
    "JF1", "JF2", "4S3", "4S4",                # Subaru
    "1GC", "1GT", "2G1", "1G1", "KL1",         # GM
    "ZAR", "ZFA",                              # Fiat / Alfa
    "VF1", "VF3", "VF7",                       # Renault / Peugeot / Citroen
    "JM1", "JM3", "JMZ",                       # Mazda
    "MRH", "PE1",                              # Other RHD markets
}


def vin_warning(value_normalized: str | None) -> str | None:
    """Return a human warning string if a VIN looks syntactically valid but
    starts with a WMI we don't recognise — likely a single-character OCR error
    on a real manufacturer prefix. Returns None when the WMI is plausible."""
    if not value_normalized or len(value_normalized) != 17:
        return None
    wmi = value_normalized[:3]
    if wmi in KNOWN_WMI_PREFIXES:
        return None
    return (
        f"VIN starts with '{wmi}' — not a recognised manufacturer prefix. "
        f"Likely OCR error on the first 3 characters. Verify against the "
        f"original document."
    )


_DATE_FORMATS = (
    "%Y-%m-%d",
    "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y",
    "%m/%d/%Y", "%m-%d-%Y",
    "%Y/%m/%d", "%Y.%m.%d",
    "%d %b %Y", "%d-%b-%Y", "%d %B %Y",
    "%b %d, %Y", "%B %d, %Y",
    "%d/%m/%y", "%d-%m-%y",
)


def normalize_date(raw: str | None) -> str | None:
    if not raw:
        return None
    s = raw.strip()
    # Strip leading time prefix like "06:05 08/01/2025" → keep "08/01/2025"
    parts = s.split()
    for chunk in (s, *parts[::-1]):
        for fmt in _DATE_FORMATS:
            try:
                return datetime.strptime(chunk, fmt).date().isoformat()
            except ValueError:
                continue
    return None


_AMOUNT_CLEAN_RE = re.compile(r"[^\d.,-]")


def normalize_amount(raw: str | None) -> str | None:
    """Return amount as a string with 2 decimals, no currency, no thousand separators."""
    if not raw:
        return None
    cleaned = _AMOUNT_CLEAN_RE.sub("", raw)
    # Some locales use "." as thousands sep — heuristic: if there are multiple
    # dots and the last group is 3 digits, treat the dots as thousands and
    # the comma as decimal. Otherwise treat comma as thousands and dot as decimal.
    if cleaned.count(",") and cleaned.count("."):
        # Both present — assume "1,234.56" form (US/UAE convention).
        cleaned = cleaned.replace(",", "")
    elif cleaned.count(",") > 1 and "." not in cleaned:
        # "1,234,567" → no decimal
        cleaned = cleaned.replace(",", "")
    elif cleaned.count(",") == 1 and "." not in cleaned:
        # Could be European "1234,56" or thousands "1,234". Decide by group size.
        left, right = cleaned.split(",")
        cleaned = f"{left}{right}" if len(right) == 3 else f"{left}.{right}"
    if not cleaned or cleaned in (".", "-", "-."):
        return None
    try:
        return f"{float(cleaned):.2f}"
    except ValueError:
        return None


def apply_normalization(field: dict[str, Any]) -> None:
    """Run deterministic normalization on a field, possibly overwriting the
    model's value_normalized when it disagrees with our deterministic pass."""
    key = field.get("key", "")
    value = field.get("value")
    server_norm: str | None = None
    if key == "chassis_vin":
        server_norm = normalize_vin(value)
    elif key in ("accident_date", "expiry_date", "invoice_date", "reported_date", "policy_start", "policy_end"):
        server_norm = normalize_date(value)
    elif key in ("invoice_amount", "recovery_amount", "premium_amount"):
        server_norm = normalize_amount(value)
    else:
        # Generic trim
        server_norm = value.strip() if isinstance(value, str) else None

    # Prefer server normalization when we computed something deterministically.
    if server_norm is not None:
        field["value_normalized"] = server_norm
    # Else leave the model's value_normalized as-is (may already be good).


# ───────────────────────── Routing decisions (brief's confidence gates) ─────────────────────────


def routing_status(field: dict[str, Any]) -> str:
    """Brief: 'Outputs falling below target confidence automatically route to
    human handlers, never defaulting to a guess.' Returns one of:
      - "auto"    : confidence meets the threshold, no handler review needed
      - "review"  : confidence below threshold OR value is null
    """
    if field.get("value") in (None, ""):
        return "review"
    conf = float(field.get("confidence", 0))
    if field.get("is_critical"):
        return "auto" if conf >= CRITICAL_THRESHOLD else "review"
    return "auto" if conf >= HIGH_THRESHOLD else "review"


DEFAULT_FIELD_LABELS: dict[str, dict[str, str]] = {
    "police_report_no": {"en": "Police Report No.", "ar": "رقم تقرير الشرطة"},
    "claim_no":         {"en": "Claim No.",         "ar": "رقم المطالبة"},
    "plate":            {"en": "Plate",             "ar": "رقم اللوحة"},
    "chassis_vin":      {"en": "Chassis / VIN",     "ar": "رقم الهيكل"},
    "invoice_amount":   {"en": "Invoice Amount",    "ar": "قيمة الفاتورة"},
}


def enforce_known_critical_keys(fields: list[dict[str, Any]]) -> None:
    """The brief enumerates exactly 5 critical keys. Set is_critical=True for
    those even if the model didn't, and is_critical=False for everything else."""
    for f in fields:
        f["is_critical"] = f.get("key") in CRITICAL_KEYS


def ensure_all_critical_present(fields: list[dict[str, Any]]) -> None:
    """The brief mandates that all 5 critical fields be ATTEMPTED on every doc.
    If the model omitted one, append a placeholder with value=null so the
    routing/audit layer always has the same five rows to reason over."""
    present = {f.get("key") for f in fields}
    for key in CRITICAL_KEYS:
        if key in present:
            continue
        labels = DEFAULT_FIELD_LABELS.get(key, {"en": key, "ar": ""})
        fields.append({
            "key": key,
            "label_en": labels["en"],
            "label_ar": labels["ar"],
            "value": None,
            "value_normalized": None,
            "confidence": 0.0,
            "page": 1,
            "bbox": None,
            "is_critical": True,
            "party": "unknown",
            "reasoning": "Field not extracted by the model — added by server-side guarantee.",
        })


def append_missing_warnings(payload: dict[str, Any]) -> None:
    kind = payload.get("kind", "other")
    expected = EXPECTED_CRITICAL_PER_KIND.get(kind, set())
    present = {f.get("key") for f in payload.get("fields", [])}
    warnings = payload.setdefault("validation_warnings", [])
    for key in sorted(expected - present):
        warnings.append(f"Missing critical field for {kind}: {key}")
    # Also warn on fields present but in review state for critical keys
    for f in payload.get("fields", []):
        if f.get("is_critical") and f.get("routing_status") == "review":
            reason = f.get("reasoning") or "below confidence threshold"
            warnings.append(
                f"Critical field {f.get('key')} needs review ({int(100 * f.get('confidence', 0))}%): {reason}"
            )
        # Sanity-check VIN WMI prefix against known manufacturers.
        if f.get("key") == "chassis_vin":
            w = vin_warning(f.get("value_normalized"))
            if w:
                warnings.append(w)
                # Also lower the field's effective trust + force review.
                if f.get("routing_status") == "auto":
                    f["routing_status"] = "review"


def coerce_empty_to_null(field: dict[str, Any]) -> None:
    """Some model outputs return value="" instead of value=null when a field
    is absent. The brief's "never guess" rule treats both as 'no value', so
    coerce empty/whitespace strings to null for cleaner downstream handling."""
    raw = field.get("value")
    if isinstance(raw, str) and not raw.strip():
        field["value"] = None
    norm = field.get("value_normalized")
    if isinstance(norm, str) and not norm.strip():
        field["value_normalized"] = None


def post_process(payload: dict[str, Any]) -> dict[str, Any]:
    """Brief's Step 1 last sub-step (Normalize) + the Mosadad governance layer
    (routing, requires_review, audit summary). Mutates and returns payload."""
    fields: list[dict[str, Any]] = payload.get("fields", [])

    enforce_known_critical_keys(fields)
    ensure_all_critical_present(fields)
    for f in fields:
        coerce_empty_to_null(f)
        apply_normalization(f)
        f["routing_status"] = routing_status(f)

    append_missing_warnings(payload)

    critical_failed = [
        f for f in fields if f.get("is_critical") and f.get("routing_status") != "auto"
    ]
    payload["requires_review"] = len(critical_failed) > 0

    # Aggregated counters for the wizard's summary banner.
    crit_total = sum(1 for f in fields if f.get("is_critical"))
    crit_passing = sum(1 for f in fields if f.get("is_critical") and f.get("routing_status") == "auto")
    review_total = sum(1 for f in fields if f.get("routing_status") == "review")
    payload["summary"] = {
        "fields_total": len(fields),
        "critical_total": crit_total,
        "critical_passing": crit_passing,
        "fields_review": review_total,
    }
    return payload


# ───────────────────────── PDF / image helpers ─────────────────────────


def pdf_to_pngs(pdf_bytes: bytes, max_pages: int = MAX_PAGES) -> list[bytes]:
    """Render a PDF to PNG bytes, one per page, capped at max_pages."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    out: list[bytes] = []
    for page in list(doc)[:max_pages]:
        pix = page.get_pixmap(dpi=150)  # 150 DPI is plenty for OpenAI vision
        out.append(pix.tobytes("png"))
    doc.close()
    return out


def _b64(image_bytes: bytes) -> str:
    return base64.b64encode(image_bytes).decode("ascii")


# ───────────────────────── Routes ─────────────────────────


@app.get("/health")
@app.get("/api/health")
def health():
    return {
        "ok": True,
        "model": DEFAULT_MODEL,
        "max_pages": MAX_PAGES,
        "openai_configured": bool(os.environ.get("OPENAI_API_KEY")),
        "thresholds": {"critical": CRITICAL_THRESHOLD, "high": HIGH_THRESHOLD},
    }


async def _extract_one_page_set(
    client: AsyncOpenAI,
    images: list[bytes],
    *,
    name: str,
    mime: str,
    model: str,
) -> dict[str, Any]:
    """Run the Step 1 OpenAI call on a single page (or page-set) and return
    a fully-normalised payload. Used by `process_document` once per PDF page
    so multi-claim bundles never get cross-claim contamination."""
    user_content: list[dict[str, Any]] = [
        {
            "type": "text",
            "text": (
                f"Filename: {name}\n"
                f"This call covers a single document (one claim's worth of "
                f"data). Run the full Step 1 pipeline: classify the document, "
                f"detect its issuer, extract every critical and high-accuracy "
                f"field, tag party for each value, and produce "
                f"value_normalized for VINs/dates/amounts where applicable.\n"
                f"\n"
                f"PAGE TRACKING: the image is preceded by a [PAGE 1] marker. "
                f"Always set the `page` field to 1.\n"
                f"\n"
                f"REQUIRED EXTRACTIONS (do not skip — return null with "
                f"reasoning if truly absent):\n"
                f"  CRITICAL: police_report_no, claim_no, plate, chassis_vin, "
                f"invoice_amount\n"
                f"  HIGH:     accident_date, at_fault_insurer, fault_attribution\n"
                f"  ALWAYS-WHEN-VISIBLE (recovery letters): policy_no, "
                f"vehicle_make, vehicle_model, vehicle_year, claimant_insurer, "
                f"insured_name\n"
                f"\n"
                f"PARTY TAG: on a recovery letter, the 'Our Insured's Details' "
                f"block belongs to party=claimant; the 'Your Insured's "
                f"Details' block belongs to party=at-fault. NEVER pull the "
                f"claimant's plate / chassis from the 'Your Insured's' block."
            ),
        },
        {"type": "text", "text": "[PAGE 1 of 1]"},
    ]
    for img in images:
        user_content.append(
            {
                "type": "image_url",
                "image_url": {
                    "url": f"data:{mime};base64,{_b64(img)}",
                    "detail": "high",
                },
            }
        )

    t0 = time.time()
    try:
        completion = await client.chat.completions.create(
            model=model,
            temperature=0,
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": "uae_motor_doc",
                    "schema": DOC_SCHEMA,
                    "strict": True,
                },
            },
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(
            status_code=502,
            detail=f"OpenAI call failed for {name}: {type(e).__name__}: {e}",
        )
    elapsed = time.time() - t0

    raw_content = completion.choices[0].message.content or "{}"
    try:
        payload: dict[str, Any] = json.loads(raw_content)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"OpenAI returned non-JSON for {name}: {e}")

    post_process(payload)

    payload["filename"] = name
    payload["model"] = model
    payload["page_count"] = len(images)
    payload["elapsed_seconds"] = round(elapsed, 2)
    payload["extracted_at"] = datetime.now(timezone.utc).isoformat()
    payload["thresholds"] = {
        "critical": CRITICAL_THRESHOLD,
        "high": HIGH_THRESHOLD,
    }
    return payload


@app.post("/api/document-analyser/process")
async def process_document(
    file: UploadFile = File(...),
    model: str = Form(DEFAULT_MODEL),
):
    """Classify and extract fields from a recovery document.

    Per-page extraction: a multi-page PDF is split into individual pages and
    each page is processed independently in parallel. This eliminates the
    cross-claim contamination that happens when GPT-4o-mini sees several
    different claims in one prompt — each page now produces its own
    self-contained ClassifiedDoc with its own claim #, plate, chassis, etc.

    Accepts: PDF, PNG, JPG, JPEG, WEBP.

    Returns: JSON ARRAY of payloads (one per page for PDFs, one item for
    single images). Each entry conforms to DOC_SCHEMA + computed
    routing_status, requires_review, summary, validation_warnings, filename,
    model, page_count (=1 for per-page), elapsed_seconds, extracted_at,
    thresholds.
    """
    client = get_client()

    name = file.filename or "upload"
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="empty file")

    lower = name.lower()
    mime = "image/png"
    try:
        if lower.endswith(".pdf"):
            page_pngs = pdf_to_pngs(raw)
            page_jobs = [(png, "image/png", _page_filename(name, i + 1, len(page_pngs)))
                         for i, png in enumerate(page_pngs)]
        elif lower.endswith((".png", ".jpg", ".jpeg", ".webp")):
            if lower.endswith((".jpg", ".jpeg")):
                mime = "image/jpeg"
            elif lower.endswith(".webp"):
                mime = "image/webp"
            page_jobs = [(raw, mime, name)]
        else:
            raise HTTPException(status_code=400, detail=f"unsupported file type: {name}")
    except HTTPException:
        raise
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"failed to read document: {e}")

    if not page_jobs:
        raise HTTPException(status_code=400, detail="document had no readable pages")

    # Fan out — one OpenAI call per page, in parallel.
    t0 = time.time()
    payloads = await asyncio.gather(
        *[
            _extract_one_page_set(
                client, [img], name=page_name, mime=page_mime, model=model
            )
            for img, page_mime, page_name in page_jobs
        ]
    )
    elapsed = time.time() - t0

    return JSONResponse(
        content=payloads,
        headers={
            "X-Elapsed-Seconds": f"{elapsed:.2f}",
            "X-Pages": str(len(payloads)),
            "X-Model": model,
        },
    )


def _page_filename(original: str, page: int, total: int) -> str:
    """Decorate a per-page filename so the UI shows page provenance.
    `samples-customer-bundle.pdf` → `samples-customer-bundle.pdf — page 3 of 5`.
    """
    if total == 1:
        return original
    return f"{original} — page {page} of {total}"


# ═════════════════════════════════════════════════════════════════════════
# STEP 2 — Visual Damage Intelligence (Mosadad brief, Use Case 2)
# ═════════════════════════════════════════════════════════════════════════
#
# Objective (slide 7): Analyze photos to create a visual evidence profile
# and cross-reference it against the police report and repair invoice.
#
# Required outputs: Make/Model/Trim, Damage location/type/severity,
# multi-panel spread, image context.
#
# PoC accuracy targets: image quality >90%, angle >85%, major panel
# damage >80%, make/model >75-85%.
#
# THE GOLDEN RULE — non-negotiable:
#   AI MUST NOT SAY:  "Damage is approved" (creates massive liability).
#   AI MUST SAY:      "Visual evidence appears to support / partially support
#                      / not support the claimed repair scope."

MAX_PHOTOS = int(os.environ.get("MAX_PHOTOS", "8"))


DAMAGE_VERDICTS = ("supports", "partially-supports", "does-not-support")
DAMAGE_TYPES = (
    "dent", "scratch", "crack", "break", "shatter", "missing",
    "deformation", "burn", "other",
)
DAMAGE_SEVERITIES = ("minor", "major", "total-loss")
PANEL_MATCHES = ("match", "unverified", "mismatch", "not-on-invoice")

# OpenAI strict-mode JSON schema for the damage analysis response.
DAMAGE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "vehicle",
        "images",
        "verdict",
        "rationale",
        "validation_warnings",
    ],
    "properties": {
        "vehicle": {
            "type": "object",
            "additionalProperties": False,
            "required": ["make", "model", "trim", "make_model_confidence"],
            "properties": {
                "make": {"type": ["string", "null"]},
                "model": {"type": ["string", "null"]},
                "trim": {"type": ["string", "null"]},
                "make_model_confidence": {"type": "number"},
            },
        },
        "images": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "image_index",
                    "image_quality",
                    "angle_score",
                    "context",
                    "panels",
                ],
                "properties": {
                    "image_index": {"type": "integer"},  # 1-indexed
                    "image_quality": {"type": "number"},  # 0..1
                    "angle_score": {"type": "number"},    # 0..1
                    "context": {"type": "string"},
                    "panels": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "additionalProperties": False,
                            "required": [
                                "label_en",
                                "label_ar",
                                "panel_key",
                                "bbox",
                                "damage_type",
                                "severity",
                                "match",
                                "confidence",
                                "reasoning",
                            ],
                            "properties": {
                                "label_en": {"type": "string"},
                                "label_ar": {"type": "string"},
                                "panel_key": {"type": "string"},
                                "bbox": {
                                    "type": ["array", "null"],
                                    "items": {"type": "number"},
                                },
                                "damage_type": {"type": "string", "enum": list(DAMAGE_TYPES)},
                                "severity":    {"type": "string", "enum": list(DAMAGE_SEVERITIES)},
                                "match":       {"type": "string", "enum": list(PANEL_MATCHES)},
                                "confidence":  {"type": "number"},
                                "reasoning":   {"type": ["string", "null"]},
                            },
                        },
                    },
                },
            },
        },
        "verdict": {"type": "string", "enum": list(DAMAGE_VERDICTS)},
        "rationale": {"type": "string"},
        "validation_warnings": {
            "type": "array",
            "items": {"type": "string"},
        },
    },
}


DAMAGE_SYSTEM_PROMPT = """You are a UAE motor insurance VISUAL DAMAGE assessor.
Your job: analyze the supplied damage photographs of ONE vehicle, identify the
make/model, list every damaged panel with location/type/severity, and
cross-reference what you see against the claimed repair scope from the invoice.
Output STRICT JSON matching the supplied schema.

═════════════════════════ THE GOLDEN RULE ═════════════════════════
You MUST NOT use the word "approved" or imply financial approval.
You MUST phrase the verdict as one of:
  - "supports"            : visual evidence appears to support the claimed scope
  - "partially-supports"  : evidence supports SOME claimed panels, not others
  - "does-not-support"    : evidence does not support the claimed scope
The handler — not you — has financial authority. Frame everything as
EVIDENCE, never as approval / authorisation / sign-off.

═════════════════════════ VEHICLE IDENTIFICATION ═════════════════════════
Identify make + model + trim from the visible badging, body lines, lights,
grille, wheels. If only a partial view is supplied, set make_model_confidence
honestly (e.g., 0.6 for "looks like a Toyota SUV but trim unclear").

═════════════════════════ PER-IMAGE OUTPUT (NON-NEGOTIABLE) ═════════════════════════
You MUST emit ONE entry in the `images` array for EACH supplied [PHOTO N] marker.
If the user uploads 3 photos, the `images` array MUST contain 3 entries —
not 1 consolidated entry, even if the photos depict the same damage from
different angles. The handler needs per-photo image_quality + angle_score
to decide which photos to keep on file.

For EACH supplied image:
  - image_index    : 1-indexed, MATCHES the [PHOTO N] marker exactly.
  - image_quality  : 0..1 — sharpness, lighting, resolution. <0.5 = poor scan.
  - angle_score    : 0..1 — is the damage clearly visible at this angle? straight-on
                     with damage centred = high; oblique / partial = lower.
  - context        : short string, e.g. "front three-quarter view, daylight,
                     garage" or "rear close-up, dim lighting, roadside".
  - panels         : list of damaged panels visible IN THIS IMAGE.

If two photos show the same damage from different angles, repeat the panel in
both image entries (each with that image's own bbox + confidence). DO NOT
silently drop or merge images.

═════════════════════════ PANEL FIELDS ═════════════════════════
For each panel:
  - label_en / label_ar : human label, both languages
  - panel_key           : machine key, snake_case, from this set if possible:
                          front_bumper, rear_bumper, hood, roof,
                          left_fender, right_fender,
                          left_front_door, right_front_door,
                          left_rear_door, right_rear_door,
                          left_quarter_panel, right_quarter_panel,
                          tailgate, trunk_lid,
                          left_headlight, right_headlight,
                          left_taillight, right_taillight,
                          left_mirror, right_mirror,
                          windshield, rear_window,
                          left_rocker_panel, right_rocker_panel,
                          grille, undercarriage, wheel
  - bbox                : [x0, y0, x1, y1] normalized to the image (0..1),
                          or null if you can't localize precisely.
  - damage_type         : dent | scratch | crack | break | shatter | missing |
                          deformation | burn | other
  - severity            : minor | major | total-loss
  - confidence          : 0..1 — your honest probability the panel is damaged
                          in the way described.
  - match               : how this panel relates to the invoice's claimed scope:
      - match           : panel IS damaged AND IS on the invoice
      - unverified      : panel might be damaged but image quality / angle is too
                          poor to tell — flag for human review
      - mismatch        : panel IS on the invoice but you DON'T see damage
                          (potential fraud / over-claim)
      - not-on-invoice  : panel IS damaged but NOT on the invoice (missed item or
                          unrelated prior damage)
    If no invoice context is supplied, set match="match" for clearly damaged
    panels and "unverified" for ambiguous ones.
  - reasoning           : short explanation, especially for unverified/mismatch.

═════════════════════════ VERDICT LOGIC ═════════════════════════
Compute the overall verdict from the panel matches:
  - "supports"           : all invoice items are matched by visible damage
  - "partially-supports" : majority matched, some mismatches/unverified
  - "does-not-support"   : majority of claimed panels show no damage,
                           OR the visible damage type/severity doesn't justify
                           the invoice's repair scope.
The rationale field must explain in 1-3 sentences which specific panels
support / mismatch the claim. Reference the panel labels.

═════════════════════════ VALIDATION_WARNINGS ═════════════════════════
List concrete concerns the human handler should review:
  - "Image 2 is too low-resolution to verify rear quarter panel"
  - "Invoice claims hood replacement but no hood damage visible in any image"
  - "Vehicle make in photos (Toyota) does not match Mulkiya make (Lexus)"
Empty array if nothing to flag.

═════════════════════════ NON-NEGOTIABLE RULES ═════════════════════════
1. NEVER say "approved", "authorised", "signed off", "good to pay".
2. NEVER fabricate damage that isn't visible. If unclear, set match="unverified".
3. Confidence is your honest probability. Be conservative on poor-quality images.
4. bbox is OPTIONAL — null when you can't localize precisely.
5. Output JSON exactly matching the schema. The runtime rejects anything else.
"""


def compute_damage_summary(payload: dict[str, Any]) -> dict[str, int]:
    """Aggregate per-panel match counts across all images."""
    counts = {"match": 0, "unverified": 0, "mismatch": 0, "not_on_invoice": 0}
    panels_total = 0
    for img in payload.get("images", []):
        for p in img.get("panels", []):
            panels_total += 1
            m = p.get("match", "unverified").replace("-", "_")
            counts[m] = counts.get(m, 0) + 1
    return {
        "images": len(payload.get("images", [])),
        "panels_total": panels_total,
        "panels_match": counts["match"],
        "panels_unverified": counts["unverified"],
        "panels_mismatch": counts["mismatch"],
        "panels_not_on_invoice": counts["not_on_invoice"],
    }


def damage_post_process(payload: dict[str, Any], expected_image_count: int) -> dict[str, Any]:
    """Add server-computed summary + requires_review flag for damage analysis.

    Also flags two model failure modes:
      - per-image consolidation (returned fewer images than supplied)
      - hallucinated image_index (out of range) — clamped to expected_image_count
    """
    images = payload.get("images", [])

    # Bound any out-of-range image_index to the supplied count.
    for img in images:
        idx = img.get("image_index")
        if not isinstance(idx, int) or idx < 1:
            img["image_index"] = 1
        elif idx > expected_image_count:
            img["image_index"] = expected_image_count

    warnings = payload.setdefault("validation_warnings", [])

    # Detect the per-image consolidation bug.
    if expected_image_count > 0 and len(images) < expected_image_count:
        warnings.append(
            f"Model consolidated {expected_image_count} supplied photos into "
            f"{len(images)} image analysis. Per-photo quality scores are not "
            f"available. Re-upload photos one at a time for the full breakdown."
        )

    payload["summary"] = compute_damage_summary(payload)
    s = payload["summary"]
    payload["requires_review"] = (
        s["panels_mismatch"] > 0
        or s["panels_unverified"] > 0
        or s["panels_not_on_invoice"] > 0
        or len(warnings) > 0
    )
    return payload


def _photo_to_b64_data_url(file_bytes: bytes, filename: str) -> tuple[str, str]:
    """Decide MIME for a photo upload + return data URL b64 string."""
    lower = filename.lower()
    if lower.endswith((".jpg", ".jpeg")):
        mime = "image/jpeg"
    elif lower.endswith(".webp"):
        mime = "image/webp"
    else:
        mime = "image/png"
    return mime, _b64(file_bytes)


@app.post("/api/document-analyser/analyze-damage")
async def analyze_damage(
    files: list[UploadFile] = File(...),
    invoice_items: str = Form("[]"),
    vehicle_hint: str = Form(""),
    model: str = Form(DEFAULT_MODEL),
):
    """Analyze damage photographs and cross-reference against the invoice scope.

    Form fields:
      - files          : one or more photo files (JPG/PNG/WEBP). Max MAX_PHOTOS.
      - invoice_items  : JSON array of strings — line items from Step 1's invoice
                         (e.g., ["Front bumper assembly", "Left fender", "Headlight"])
      - vehicle_hint   : optional plain-text hint from Step 1 (e.g., "Volkswagen ID.4 Pro
                         · Plate Dubai R 23032 · Chassis WVWZZZ1KZAW123456")
      - model          : optional OpenAI model override

    Returns: JSON conforming to DAMAGE_SCHEMA + summary + requires_review +
    extracted_at + filename list + page_count (= image count).
    """
    client = get_client()

    if not files:
        raise HTTPException(status_code=400, detail="no files uploaded")
    if len(files) > MAX_PHOTOS:
        raise HTTPException(
            status_code=400,
            detail=f"too many photos: {len(files)} > MAX_PHOTOS={MAX_PHOTOS}",
        )

    # Read every file + compute base64 data URLs.
    photos: list[tuple[str, str, str]] = []  # (filename, mime, b64)
    for f in files:
        raw = await f.read()
        if not raw:
            raise HTTPException(status_code=400, detail=f"empty file: {f.filename}")
        name = f.filename or "photo"
        lower = name.lower()
        if not lower.endswith((".jpg", ".jpeg", ".png", ".webp", ".heic")):
            raise HTTPException(
                status_code=400, detail=f"unsupported photo type: {name}",
            )
        mime, b64 = _photo_to_b64_data_url(raw, name)
        photos.append((name, mime, b64))

    # Parse invoice items context (best effort — if malformed, use empty list).
    try:
        items: list[str] = json.loads(invoice_items) if invoice_items else []
        if not isinstance(items, list):
            items = []
        items = [str(x).strip() for x in items if str(x).strip()]
    except Exception:
        items = []

    items_block = (
        "\n".join(f"  - {x}" for x in items)
        if items
        else "  (no invoice line items supplied — assess damage on its own)"
    )
    vehicle_hint_block = (
        f"Vehicle hint from Step 1: {vehicle_hint}\n" if vehicle_hint else ""
    )

    user_content: list[dict[str, Any]] = [
        {
            "type": "text",
            "text": (
                f"{len(photos)} damage photograph{'s' if len(photos) != 1 else ''} supplied.\n"
                f"{vehicle_hint_block}"
                f"Invoice claims the following repair scope:\n{items_block}\n"
                f"\n"
                f"Each image is preceded by a [PHOTO N of {len(photos)}] marker. Use that "
                f"exact image_index in your response. For each image: identify visible "
                f"damaged panels, score image_quality + angle_score honestly, and tag each "
                f"panel's match relative to the invoice scope. Then return ONE overall "
                f"verdict and rationale referencing specific panels."
            ),
        }
    ]
    for idx, (name, mime, b64) in enumerate(photos, 1):
        user_content.append({"type": "text", "text": f"[PHOTO {idx} of {len(photos)}] {name}"})
        user_content.append(
            {
                "type": "image_url",
                "image_url": {
                    "url": f"data:{mime};base64,{b64}",
                    "detail": "high",
                },
            }
        )

    t0 = time.time()
    try:
        completion = await client.chat.completions.create(
            model=model,
            temperature=0,
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": "damage_assessment",
                    "schema": DAMAGE_SCHEMA,
                    "strict": True,
                },
            },
            messages=[
                {"role": "system", "content": DAMAGE_SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(
            status_code=502,
            detail=f"OpenAI call failed: {type(e).__name__}: {e}",
        )
    elapsed = time.time() - t0

    raw_content = completion.choices[0].message.content or "{}"
    try:
        payload: dict[str, Any] = json.loads(raw_content)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"OpenAI returned non-JSON: {e}")

    damage_post_process(payload, expected_image_count=len(photos))

    payload["filenames"] = [name for name, _, _ in photos]
    payload["model"] = model
    payload["page_count"] = len(photos)
    payload["elapsed_seconds"] = round(elapsed, 2)
    payload["extracted_at"] = datetime.now(timezone.utc).isoformat()
    payload["invoice_items_used"] = items

    return JSONResponse(
        content=payload,
        headers={
            "X-Elapsed-Seconds": f"{elapsed:.2f}",
            "X-Model": model,
            "X-Photo-Count": str(len(photos)),
        },
    )


# ═════════════════════════════════════════════════════════════════════════
# STEP 3 — Evidence Readiness Checker (Mosadad brief, Use Case 3)
# ═════════════════════════════════════════════════════════════════════════
#
# Objective (slide 8): Synthesize docs, images, and rules to ensure a file
# is financially viable BEFORE counterparty submission.
#
# This is a RULE-BASED engine — no OpenAI calls. Takes Step 1's extracted
# fields + Step 2's damage verdict and decides go/no-go.
#
# Brief's exact rule set:
#   BLOCKERS (submission prevented):
#     - Missing mandatory docs (Police Report, Invoice)
#     - Recovery amount > Invoice amount
#     - Duplicate claim detected
#     - Policy expired before loss
#   WARNINGS (human review required, submission allowed):
#     - Plate/Chassis mismatch across documents
#     - Visual damage does not support claimed repair scope
#     - Low-confidence extraction score requiring override
#
# Score bands per slide 8:
#   90-100  Sage Green  Submission ready
#   70-89   Yellow      Ready with warnings
#   40-69   Amber       Significant gaps
#    0-39   Crimson     Submission blocked

READINESS_RULES_VERSION = "1.0.0"

DEFAULT_BLOCKER_WEIGHT = 35
DEFAULT_WARNING_WEIGHT = 10

# Stub: claims known to be already in flight. Production swaps this for a
# real Mosadad claims-database lookup.
KNOWN_DUPLICATE_CLAIM_NOS: set[str] = {
    # Empty for now. Populate in a real deploy from the claims registry.
}


def _band_from_score(score: int) -> str:
    if score >= 90:
        return "sage"
    if score >= 70:
        return "yellow"
    if score >= 40:
        return "amber"
    return "crimson"


def _field_value(doc: dict[str, Any], key: str) -> str | None:
    """Return the first non-empty value for `key` in a Step-1 doc's fields[]."""
    for f in doc.get("fields", []) or []:
        if f.get("key") == key:
            v = f.get("value_normalized") or f.get("value")
            if v:
                return str(v)
    return None


def _all_field_values(documents: list[dict[str, Any]], key: str) -> list[tuple[str, str]]:
    """Return [(filename, value), ...] for every doc that has `key` populated."""
    out: list[tuple[str, str]] = []
    for d in documents:
        v = _field_value(d, key)
        if v:
            out.append((d.get("filename", "?"), v))
    return out


def _parse_amount(v: str | None) -> float | None:
    if not v:
        return None
    try:
        return float(re.sub(r"[^\d.]", "", v))
    except (ValueError, TypeError):
        return None


def _parse_iso_date(v: str | None):
    if not v:
        return None
    try:
        return datetime.strptime(v[:10], "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return None


def _make_issue(
    *,
    key: str,
    severity: str,                 # "blocker" or "warning"
    message: str,
    weight: int,
    field: str | None = None,
    suggestion: str | None = None,
) -> dict[str, Any]:
    return {
        "key": key,
        "severity": severity,
        "message": message,
        "weight": weight,
        "field": field,
        "suggestion": suggestion,
    }


def evaluate_readiness(
    documents: list[dict[str, Any]],
    damage: dict[str, Any] | None,
    recovery_amount: str | None,
) -> dict[str, Any]:
    """Run the full Mosadad slide-8 rule set. Returns the readiness report."""
    blockers: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    rule_trace: list[dict[str, Any]] = []

    kinds_present = {d.get("kind") for d in documents}

    # ─── BLOCKERS ───────────────────────────────────────────────────────

    # B1: Police Report present.
    # A bundled PDF may be classified as `invoice` (dominant) but still contain
    # a police-report page — in that case Step 1 will have populated
    # `police_report_no`. Treat presence of that field as evidence of a police
    # report being in the supplied content.
    has_police_kind = "police-report" in kinds_present
    has_police_field = any(_field_value(d, "police_report_no") for d in documents)
    has_police = has_police_kind or has_police_field
    rule_trace.append({
        "rule": "B1_police_report_present",
        "passed": has_police,
        "values": {"by_kind": has_police_kind, "by_field": has_police_field},
    })
    if not has_police:
        blockers.append(_make_issue(
            key="missing_police_report",
            severity="blocker",
            message="No Police Report in the supplied documents.",
            weight=DEFAULT_BLOCKER_WEIGHT,
            suggestion="Upload the police accident report (Dubai Police / eGov / Saeed / Rafid).",
        ))

    # B2: Invoice present.
    # Same logic: even if dominant kind isn't `invoice`, the presence of an
    # extracted invoice_amount or any invoice_line_items proves the content.
    has_invoice_kind = "invoice" in kinds_present
    has_invoice_amount = any(_field_value(d, "invoice_amount") for d in documents)
    has_invoice_lines = any(d.get("invoice_line_items") for d in documents)
    has_invoice = has_invoice_kind or has_invoice_amount or has_invoice_lines
    rule_trace.append({
        "rule": "B2_invoice_present",
        "passed": has_invoice,
        "values": {
            "by_kind": has_invoice_kind,
            "by_amount_field": has_invoice_amount,
            "by_line_items": has_invoice_lines,
        },
    })
    if not has_invoice:
        blockers.append(_make_issue(
            key="missing_invoice",
            severity="blocker",
            message="No repair Invoice in the supplied documents.",
            weight=DEFAULT_BLOCKER_WEIGHT,
            suggestion="Upload the garage / body-shop tax invoice (with parts + labour breakdown).",
        ))

    # B3: Recovery amount <= Invoice amount
    invoice_amt: float | None = None
    for d in documents:
        v = _parse_amount(_field_value(d, "invoice_amount"))
        if v is not None:
            invoice_amt = v
            break
    recovery_amt = _parse_amount(recovery_amount)
    if recovery_amt is not None and invoice_amt is not None:
        passed = recovery_amt <= invoice_amt
        rule_trace.append({
            "rule": "B3_recovery_lte_invoice",
            "passed": passed,
            "values": {"recovery": recovery_amt, "invoice": invoice_amt},
        })
        if not passed:
            blockers.append(_make_issue(
                key="recovery_exceeds_invoice",
                severity="blocker",
                message=(
                    f"Recovery amount AED {recovery_amt:,.2f} exceeds invoice "
                    f"amount AED {invoice_amt:,.2f}."
                ),
                weight=DEFAULT_BLOCKER_WEIGHT,
                field="invoice_amount",
                suggestion="Adjust the recovery claim to match the invoice total.",
            ))
    else:
        rule_trace.append({
            "rule": "B3_recovery_lte_invoice",
            "passed": None,
            "note": "skipped — recovery_amount or invoice_amount missing",
        })

    # B4: Duplicate claim detected
    claim_no = None
    for d in documents:
        claim_no = _field_value(d, "claim_no")
        if claim_no:
            break
    if claim_no:
        is_dup = claim_no in KNOWN_DUPLICATE_CLAIM_NOS
        rule_trace.append({
            "rule": "B4_duplicate_claim",
            "passed": not is_dup,
            "values": {"claim_no": claim_no},
        })
        if is_dup:
            blockers.append(_make_issue(
                key="duplicate_claim",
                severity="blocker",
                message=f"Claim number {claim_no} is already registered in the system.",
                weight=DEFAULT_BLOCKER_WEIGHT,
                field="claim_no",
                suggestion="Verify the claim number; close the duplicate.",
            ))
    else:
        rule_trace.append({
            "rule": "B4_duplicate_claim",
            "passed": None,
            "note": "skipped — claim_no missing",
        })

    # B5: Policy expired before loss
    policy_end = None
    accident = None
    for d in documents:
        if not policy_end:
            policy_end = _parse_iso_date(_field_value(d, "policy_end_date") or _field_value(d, "expiry_date"))
        if not accident:
            accident = _parse_iso_date(_field_value(d, "accident_date"))
        if policy_end and accident:
            break
    if policy_end and accident:
        passed = policy_end >= accident
        rule_trace.append({
            "rule": "B5_policy_active_at_loss",
            "passed": passed,
            "values": {"policy_end": policy_end.isoformat(), "accident_date": accident.isoformat()},
        })
        if not passed:
            blockers.append(_make_issue(
                key="policy_expired_before_loss",
                severity="blocker",
                message=(
                    f"Policy expired {policy_end.isoformat()}, before accident on "
                    f"{accident.isoformat()}."
                ),
                weight=DEFAULT_BLOCKER_WEIGHT,
                suggestion="Confirm the correct policy was in force on the accident date.",
            ))
    else:
        rule_trace.append({
            "rule": "B5_policy_active_at_loss",
            "passed": None,
            "note": "skipped — policy_end_date or accident_date missing",
        })

    # ─── WARNINGS ───────────────────────────────────────────────────────

    # W1: Plate / Chassis mismatch across documents
    for key in ("plate", "chassis_vin"):
        values = _all_field_values(documents, key)
        if len(values) >= 2:
            uniq = {v.upper().replace(" ", "") for _, v in values}
            passed = len(uniq) == 1
            rule_trace.append({
                "rule": f"W1_{key}_consistent",
                "passed": passed,
                "values": [{"file": fn, "value": v} for fn, v in values],
            })
            if not passed:
                warnings.append(_make_issue(
                    key=f"{key}_mismatch",
                    severity="warning",
                    message=(
                        f"{key.replace('_', ' ').title()} differs across documents: "
                        + " vs ".join(sorted({v for _, v in values}))
                    ),
                    weight=DEFAULT_WARNING_WEIGHT,
                    field=key,
                    suggestion=f"Verify the {key.replace('_', ' ')} on the source documents and HiTL-correct any mis-extraction.",
                ))

    # W2: Visual damage doesn't support claimed scope
    if damage:
        verdict = damage.get("verdict")
        passed = verdict == "supports"
        rule_trace.append({
            "rule": "W2_damage_supports_scope",
            "passed": passed,
            "values": {"verdict": verdict},
        })
        if verdict in ("partially-supports", "does-not-support"):
            warnings.append(_make_issue(
                key="damage_doesnt_support_scope",
                severity="warning",
                message=(
                    f"Step 2 verdict '{verdict}' — visual evidence does not fully "
                    f"justify the claimed repair scope."
                ),
                weight=DEFAULT_WARNING_WEIGHT + (5 if verdict == "does-not-support" else 0),
                suggestion=damage.get("rationale") or "Review the damage analysis and the invoice line items together.",
            ))
    else:
        rule_trace.append({"rule": "W2_damage_supports_scope", "passed": None, "note": "skipped — Step 2 not run"})

    # W3: Low-confidence extraction needing override
    review_count = sum(1 for d in documents if d.get("requires_review"))
    if review_count > 0:
        rule_trace.append({
            "rule": "W3_low_confidence_extraction",
            "passed": False,
            "values": {"docs_needing_review": review_count},
        })
        warnings.append(_make_issue(
            key="low_confidence_extraction",
            severity="warning",
            message=(
                f"{review_count} document{'s' if review_count != 1 else ''} flagged "
                f"by Step 1 as needing handler override (low-confidence critical fields)."
            ),
            weight=DEFAULT_WARNING_WEIGHT,
            suggestion="Open the claim, jump to the File tab, override any flagged value.",
        ))
    else:
        rule_trace.append({"rule": "W3_low_confidence_extraction", "passed": True})

    # W4: Damage detected not on invoice (Step 2 surfacing)
    if damage:
        not_on_invoice = damage.get("summary", {}).get("panels_not_on_invoice", 0)
        rule_trace.append({
            "rule": "W4_extra_damage_not_on_invoice",
            "passed": not_on_invoice == 0,
            "values": {"panels_not_on_invoice": not_on_invoice},
        })
        if not_on_invoice > 0:
            warnings.append(_make_issue(
                key="damage_not_on_invoice",
                severity="warning",
                message=(
                    f"Step 2 detected {not_on_invoice} panel(s) damaged in the photos "
                    f"but NOT claimed on the invoice."
                ),
                weight=DEFAULT_WARNING_WEIGHT,
                suggestion="Decide: is this prior unrelated damage, or a missed line item the garage forgot to claim?",
            ))

    # W5: VIN WMI suspicious (already flagged by Step 1's validation_warnings)
    for d in documents:
        for w in d.get("validation_warnings", []) or []:
            if "WMI" in w or "manufacturer prefix" in w:
                warnings.append(_make_issue(
                    key="vin_wmi_suspicious",
                    severity="warning",
                    message=w,
                    weight=DEFAULT_WARNING_WEIGHT,
                    field="chassis_vin",
                    suggestion="Re-examine the VIN against the Mulkiya / invoice header.",
                ))
                break  # only one VIN warning per claim

    # ─── SCORE ──────────────────────────────────────────────────────────

    score = 100
    for b in blockers:
        score -= b["weight"]
    for w in warnings:
        score -= w["weight"]
    score = max(0, min(100, score))

    band = _band_from_score(score)
    if blockers:
        status = "blocked"
    elif warnings:
        status = "ready-with-warnings"
    else:
        status = "ready"

    return {
        "score": score,
        "band": band,
        "status": status,
        "blockers": blockers,
        "warnings": warnings,
        "rule_trace": rule_trace,
        "submission_allowed": len(blockers) == 0,
        "rules_version": READINESS_RULES_VERSION,
        "extracted_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "blockers_count": len(blockers),
            "warnings_count": len(warnings),
            "rules_evaluated": len(rule_trace),
            "rules_passed": sum(1 for r in rule_trace if r.get("passed") is True),
            "rules_failed": sum(1 for r in rule_trace if r.get("passed") is False),
            "rules_skipped": sum(1 for r in rule_trace if r.get("passed") is None),
        },
    }


@app.post("/api/document-analyser/check-readiness")
async def check_readiness(payload: dict[str, Any]):
    """Step 3 of the brief — Evidence Readiness Checker.

    Pure rule engine, no OpenAI call. Takes the JSON output of Step 1 + Step 2
    and computes a 0..100 readiness score, blocker list, warning list, and
    full rule trace for audit.

    Body shape:
      {
        "documents":       [<Step-1 doc>, ...],   # required
        "damage":          <Step-2 result> | null, # optional
        "recovery_amount": "18420.00" | null       # optional, claim-level
      }
    """
    documents = payload.get("documents") or []
    if not isinstance(documents, list):
        raise HTTPException(status_code=400, detail="`documents` must be an array")
    damage = payload.get("damage")
    recovery_amount = payload.get("recovery_amount")
    return evaluate_readiness(documents, damage, recovery_amount)


@app.exception_handler(Exception)
async def unhandled(request, exc):
    traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={"detail": f"{type(exc).__name__}: {exc}"},
    )
