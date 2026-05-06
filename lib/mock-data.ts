import type {
  Claim,
  ReadinessBand,
  PriorityBreakdown,
  SourceDoc,
  ExtractedField,
  AuditEntry,
} from "./types";

const PRIORITY_WEIGHTS: PriorityBreakdown = {
  recoveryAmount: 25,
  recoveryAge: 20,
  evidenceReadiness: 15,
  slaBreachRisk: 15,
  counterpartyDelay: 10,
  disputeAndVisualConfidence: 15,
};

export const PRIORITY_LEGEND: ReadonlyArray<{
  key: keyof PriorityBreakdown;
  weight: number;
  label: { en: string; ar: string };
}> = [
  { key: "recoveryAmount", weight: 25, label: { en: "Recovery Amount", ar: "مبلغ الاسترداد" } },
  { key: "recoveryAge", weight: 20, label: { en: "Recovery Age", ar: "عمر المطالبة" } },
  {
    key: "evidenceReadiness",
    weight: 15,
    label: { en: "Evidence Readiness", ar: "جاهزية الأدلة" },
  },
  {
    key: "slaBreachRisk",
    weight: 15,
    label: { en: "SLA Breach Risk", ar: "مخاطر خرق اتفاقية الخدمة" },
  },
  {
    key: "counterpartyDelay",
    weight: 10,
    label: { en: "Counterparty Delay", ar: "تأخير الطرف المقابل" },
  },
  {
    key: "disputeAndVisualConfidence",
    weight: 15,
    label: { en: "Dispute & Visual Confidence", ar: "النزاع وثقة الصور" },
  },
];

function bandFor(score: number): ReadinessBand {
  if (score >= 90) return "sage";
  if (score >= 70) return "yellow";
  if (score >= 40) return "amber";
  return "crimson";
}

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

const CL001_DOCS: SourceDoc[] = [
  {
    id: "d1",
    kind: "police-report",
    issuer: "dubai-police",
    filename: "DubaiPolice_PR-98221.pdf",
    pageCount: 3,
    uploadedAt: daysAgo(8),
  },
  {
    id: "d2",
    kind: "mulkiya",
    issuer: "rta",
    filename: "Mulkiya_230322.pdf",
    pageCount: 1,
    uploadedAt: daysAgo(8),
  },
  {
    id: "d3",
    kind: "invoice",
    issuer: "garage",
    filename: "AlFuttaim_Invoice_INV-9610.pdf",
    pageCount: 2,
    uploadedAt: daysAgo(6),
  },
  {
    id: "d4",
    kind: "policy",
    issuer: "insurer",
    filename: "Policy_2026-CL-001.pdf",
    pageCount: 12,
    uploadedAt: daysAgo(8),
  },
];

const CL001_FIELDS: ExtractedField[] = [
  {
    id: "f1",
    group: "police-report",
    key: "policeReportNo",
    label: { en: "Police Report #", ar: "رقم تقرير الشرطة" },
    value: "PR-98221-2026",
    confidence: 0.98,
    critical: true,
    source: { docId: "d1", page: 1, bbox: { x: 12, y: 8, w: 28, h: 4 } },
  },
  {
    id: "f2",
    group: "police-report",
    key: "claimNo",
    label: { en: "Claim #", ar: "رقم المطالبة" },
    value: "CL-2026-9610",
    confidence: 0.96,
    critical: true,
    source: { docId: "d1", page: 1, bbox: { x: 60, y: 8, w: 28, h: 4 } },
  },
  {
    id: "f3",
    group: "police-report",
    key: "accidentDate",
    label: { en: "Accident Date", ar: "تاريخ الحادث" },
    value: "2026-04-21",
    confidence: 0.94,
    critical: false,
    source: { docId: "d1", page: 1 },
  },
  {
    id: "f4",
    group: "police-report",
    key: "atFaultInsurer",
    label: { en: "At-Fault Insurer", ar: "شركة تأمين الطرف المخطئ" },
    value: "Oman Insurance",
    confidence: 0.91,
    critical: false,
    source: { docId: "d1", page: 2 },
  },
  {
    id: "f5",
    group: "police-report",
    key: "faultAttribution",
    label: { en: "Fault Attribution", ar: "تحديد الخطأ" },
    value: "Other party 100%",
    confidence: 0.93,
    critical: false,
    source: { docId: "d1", page: 2 },
  },
  {
    id: "f6",
    group: "mulkiya",
    key: "plate",
    label: { en: "Plate #", ar: "رقم اللوحة" },
    value: "Dubai R 23032",
    confidence: 0.97,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f7",
    group: "mulkiya",
    key: "chassis",
    label: { en: "Chassis / VIN", ar: "رقم الهيكل" },
    value: "WVWZZZ1KZAW123456",
    confidence: 0.99,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f8",
    group: "mulkiya",
    key: "ownerName",
    label: { en: "Registered Owner", ar: "المالك المسجل" },
    value: "Ahmed Al Mansouri",
    confidence: 0.95,
    critical: false,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f9",
    group: "invoice",
    key: "invoiceNo",
    label: { en: "Invoice #", ar: "رقم الفاتورة" },
    value: "INV-9610",
    confidence: 0.98,
    critical: false,
    source: { docId: "d3", page: 1 },
  },
  {
    id: "f10",
    group: "invoice",
    key: "invoiceAmount",
    label: { en: "Invoice Amount", ar: "قيمة الفاتورة" },
    value: "AED 18,420.00",
    confidence: 0.97,
    critical: true,
    source: { docId: "d3", page: 2 },
  },
  {
    id: "f11",
    group: "invoice",
    key: "garageName",
    label: { en: "Garage", ar: "الورشة" },
    value: "Al-Futtaim Service Center",
    confidence: 0.92,
    critical: false,
    source: { docId: "d3", page: 1 },
  },
  {
    id: "f12",
    group: "policy",
    key: "policyNo",
    label: { en: "Policy #", ar: "رقم البوليصة" },
    value: "POL-2026-44-110982",
    confidence: 0.96,
    critical: false,
    source: { docId: "d4", page: 1 },
  },
];

const CL001_AUDIT: AuditEntry[] = [
  {
    id: "a1",
    fieldId: "f4",
    fieldLabel: { en: "At-Fault Insurer", ar: "شركة تأمين الطرف المخطئ" },
    originalValue: "Oman Ins.",
    finalValue: "Oman Insurance",
    source: { docId: "d1", page: 2 },
    editedBy: "noor.handler@mosadad.ae",
    editedAt: daysAgo(5),
  },
];

const CL002_DOCS: SourceDoc[] = [
  {
    id: "d1",
    kind: "police-report",
    issuer: "dubai-police",
    filename: "DubaiPolice_PR-77410.pdf",
    pageCount: 2,
    uploadedAt: daysAgo(45),
  },
  {
    id: "d2",
    kind: "mulkiya",
    issuer: "rta",
    filename: "Mulkiya_AB-44211.pdf",
    pageCount: 1,
    uploadedAt: daysAgo(45),
  },
  {
    id: "d3",
    kind: "invoice",
    issuer: "garage",
    filename: "BodyShop_Invoice_INV-3320.pdf",
    pageCount: 1,
    uploadedAt: daysAgo(30),
  },
];

const CL002_FIELDS: ExtractedField[] = [
  {
    id: "f1",
    group: "police-report",
    key: "policeReportNo",
    label: { en: "Police Report #", ar: "رقم تقرير الشرطة" },
    value: "PR-77410-2026",
    confidence: 0.95,
    critical: true,
    source: { docId: "d1", page: 1 },
  },
  {
    id: "f2",
    group: "police-report",
    key: "claimNo",
    label: { en: "Claim #", ar: "رقم المطالبة" },
    value: "CL-2026-3320",
    confidence: 0.88,
    critical: true,
    source: { docId: "d1", page: 1 },
  },
  {
    id: "f3",
    group: "police-report",
    key: "accidentDate",
    label: { en: "Accident Date", ar: "تاريخ الحادث" },
    value: "2026-03-19",
    confidence: 0.92,
    critical: false,
    source: { docId: "d1", page: 1 },
  },
  {
    id: "f4",
    group: "mulkiya",
    key: "plate",
    label: { en: "Plate #", ar: "رقم اللوحة" },
    value: "Sharjah B 44211",
    confidence: 0.93,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f5",
    group: "mulkiya",
    key: "chassis",
    label: { en: "Chassis / VIN", ar: "رقم الهيكل" },
    value: "JTHBE96S180054321",
    confidence: 0.71,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f6",
    group: "invoice",
    key: "invoiceNo",
    label: { en: "Invoice #", ar: "رقم الفاتورة" },
    value: "INV-3320",
    confidence: 0.96,
    critical: false,
    source: { docId: "d3", page: 1 },
  },
  {
    id: "f7",
    group: "invoice",
    key: "invoiceAmount",
    label: { en: "Invoice Amount", ar: "قيمة الفاتورة" },
    value: "AED 9,800.00",
    confidence: 0.94,
    critical: true,
    source: { docId: "d3", page: 1 },
  },
  {
    id: "f8",
    group: "invoice",
    key: "chassisOnInvoice",
    label: { en: "Chassis on Invoice", ar: "رقم الهيكل في الفاتورة" },
    value: "JTHBE96S180054320",
    confidence: 0.86,
    critical: true,
    source: { docId: "d3", page: 1 },
  },
];

const CL003_DOCS: SourceDoc[] = [
  {
    id: "d1",
    kind: "police-report",
    issuer: "dubai-police",
    filename: "DubaiPolice_PR-12005.pdf",
    pageCount: 2,
    uploadedAt: daysAgo(72),
  },
  {
    id: "d2",
    kind: "mulkiya",
    issuer: "rta",
    filename: "Mulkiya_K-99001.pdf",
    pageCount: 1,
    uploadedAt: daysAgo(72),
  },
];

const CL003_FIELDS: ExtractedField[] = [
  {
    id: "f1",
    group: "police-report",
    key: "policeReportNo",
    label: { en: "Police Report #", ar: "رقم تقرير الشرطة" },
    value: "PR-12005-2026",
    confidence: 0.97,
    critical: true,
    source: { docId: "d1", page: 1 },
  },
  {
    id: "f2",
    group: "mulkiya",
    key: "plate",
    label: { en: "Plate #", ar: "رقم اللوحة" },
    value: "Dubai K 99001",
    confidence: 0.94,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
  {
    id: "f3",
    group: "mulkiya",
    key: "chassis",
    label: { en: "Chassis / VIN", ar: "رقم الهيكل" },
    value: "5YJ3E1EA7KF317842",
    confidence: 0.96,
    critical: true,
    source: { docId: "d2", page: 1 },
  },
];

export const CLAIMS: Claim[] = [
  {
    id: "CL-001",
    reference: "MSD-2026-CL-001",
    claimant: { name: "Ahmed Al Mansouri", insurer: "Salama Takaful" },
    atFault: { name: "Faisal Al Marri", insurer: "Oman Insurance" },
    plate: "Dubai R 23032",
    chassis: "WVWZZZ1KZAW123456",
    accidentDate: daysAgo(13),
    reportedDate: daysAgo(8),
    agingDays: 8,
    recoveryAmount: 18420,
    invoiceAmount: 18420,
    currency: "AED",
    owner: "Noor Al Hashimi",
    stage: "review",
    slaStatus: "support",
    priorityScore: 82,
    priorityBreakdown: PRIORITY_WEIGHTS,
    documents: CL001_DOCS,
    fields: CL001_FIELDS,
    damage: {
      vehicle: { make: "Volkswagen", model: "ID.4", trim: "Pro" },
      verdict: "supports",
      rationale: {
        en: "Visual evidence appears to support the claimed repair scope across two confirmed panels. Right door is unverified due to image angle.",
        ar: "الأدلة المرئية تدعم نطاق الإصلاح المطالب به على لوحتين مؤكدتين. الباب الأيمن غير مؤكد بسبب زاوية الصورة.",
      },
      images: [
        {
          id: "img1",
          src: "/clips/placeholder-vehicle.svg",
          caption: { en: "Front three-quarter view", ar: "منظر أمامي بزاوية ثلاثة أرباع" },
          imageQuality: 0.94,
          angleScore: 0.88,
          panels: [
            {
              id: "p1",
              label: { en: "Front Bumper", ar: "المصد الأمامي" },
              match: "match",
              confidence: 0.93,
              bbox: { x: 6, y: 58, w: 32, h: 22 },
            },
            {
              id: "p2",
              label: { en: "Left Fender", ar: "الرفرف الأيسر" },
              match: "match",
              confidence: 0.9,
              bbox: { x: 8, y: 36, w: 20, h: 22 },
            },
            {
              id: "p3",
              label: { en: "Right Door", ar: "الباب الأيمن" },
              match: "unverified",
              confidence: 0.61,
              bbox: { x: 56, y: 38, w: 18, h: 26 },
            },
          ],
        },
      ],
    },
    readiness: {
      value: 82,
      band: bandFor(82),
      issues: [
        {
          id: "r1",
          level: "warning",
          message: {
            en: "Right door damage requires a higher-resolution photo for verification.",
            ar: "ضرر الباب الأيمن يحتاج إلى صورة بدقة أعلى للتحقق.",
          },
        },
      ],
    },
    auditTrail: CL001_AUDIT,
  },
  {
    id: "CL-002",
    reference: "MSD-2026-CL-002",
    claimant: { name: "Mariam Al Suwaidi", insurer: "Sukoon Insurance" },
    atFault: { name: "Hassan Al Zaabi", insurer: "Adamjee Insurance" },
    plate: "Sharjah B 44211",
    chassis: "JTHBE96S180054321",
    accidentDate: daysAgo(50),
    reportedDate: daysAgo(45),
    agingDays: 45,
    recoveryAmount: 9800,
    invoiceAmount: 9800,
    currency: "AED",
    owner: "Khalid Bin Saif",
    stage: "review",
    slaStatus: "support",
    priorityScore: 60,
    priorityBreakdown: PRIORITY_WEIGHTS,
    documents: CL002_DOCS,
    fields: CL002_FIELDS,
    damage: {
      vehicle: { make: "Lexus", model: "RX 350", trim: "Premier" },
      verdict: "partially-supports",
      rationale: {
        en: "Two of three claimed panels are visible. Rear quarter panel damage is not visible in the supplied photographs.",
        ar: "لوحتان من ثلاث لوحات مطالب بها مرئية. ضرر اللوحة الخلفية الجانبية غير مرئي في الصور المقدمة.",
      },
      images: [
        {
          id: "img1",
          src: "/clips/placeholder-vehicle.svg",
          caption: { en: "Rear angle, low resolution", ar: "منظر خلفي بدقة منخفضة" },
          imageQuality: 0.71,
          angleScore: 0.74,
          panels: [
            {
              id: "p1",
              label: { en: "Rear Bumper", ar: "المصد الخلفي" },
              match: "match",
              confidence: 0.84,
              bbox: { x: 28, y: 60, w: 38, h: 22 },
            },
            {
              id: "p2",
              label: { en: "Left Tail Light", ar: "الضوء الخلفي الأيسر" },
              match: "match",
              confidence: 0.8,
              bbox: { x: 14, y: 44, w: 14, h: 16 },
            },
            {
              id: "p3",
              label: { en: "Rear Quarter Panel", ar: "اللوحة الخلفية الجانبية" },
              match: "mismatch",
              confidence: 0.47,
              bbox: { x: 60, y: 32, w: 26, h: 28 },
            },
          ],
        },
      ],
    },
    readiness: {
      value: 58,
      band: bandFor(58),
      issues: [
        {
          id: "r1",
          level: "warning",
          message: {
            en: "Chassis number on the invoice (JTHBE96S180054320) does not match the Mulkiya (JTHBE96S180054321).",
            ar: "رقم الهيكل في الفاتورة (JTHBE96S180054320) لا يتطابق مع الملكية (JTHBE96S180054321).",
          },
        },
        {
          id: "r2",
          level: "warning",
          message: {
            en: "Visual evidence does not fully support the claimed repair scope (rear quarter panel).",
            ar: "الأدلة المرئية لا تدعم نطاق الإصلاح المطالب به بالكامل (اللوحة الخلفية الجانبية).",
          },
        },
        {
          id: "r3",
          level: "warning",
          message: {
            en: "Chassis extraction confidence (71%) is below the 95% threshold for critical fields.",
            ar: "ثقة استخراج رقم الهيكل (71%) أقل من حد 95% للحقول الحرجة.",
          },
        },
      ],
    },
    auditTrail: [],
  },
  {
    id: "CL-003",
    reference: "MSD-2026-CL-003",
    claimant: { name: "Khalifa Al Nuaimi", insurer: "Salama Takaful" },
    atFault: { name: "Unknown", insurer: "Pending Identification" },
    plate: "Dubai K 99001",
    chassis: "5YJ3E1EA7KF317842",
    accidentDate: daysAgo(85),
    reportedDate: daysAgo(72),
    agingDays: 72,
    recoveryAmount: 32500,
    invoiceAmount: 0,
    currency: "AED",
    owner: "Noor Al Hashimi",
    stage: "intake",
    slaStatus: "critical",
    priorityScore: 89,
    priorityBreakdown: PRIORITY_WEIGHTS,
    documents: CL003_DOCS,
    fields: CL003_FIELDS,
    damage: {
      vehicle: { make: "Tesla", model: "Model 3", trim: "Long Range" },
      verdict: "does-not-support",
      rationale: {
        en: "No repair invoice or damage photographs supplied. Visual evidence cannot be assessed against a non-existent repair scope.",
        ar: "لم يتم تقديم فاتورة إصلاح أو صور للضرر. لا يمكن تقييم الأدلة المرئية مقابل نطاق إصلاح غير موجود.",
      },
      images: [],
    },
    readiness: {
      value: 24,
      band: bandFor(24),
      issues: [
        {
          id: "r1",
          level: "blocker",
          message: {
            en: "Mandatory document missing: repair invoice.",
            ar: "مستند إلزامي مفقود: فاتورة الإصلاح.",
          },
        },
        {
          id: "r2",
          level: "blocker",
          message: {
            en: "At-fault party identification incomplete; counterparty insurer unknown.",
            ar: "تحديد الطرف المخطئ غير مكتمل؛ شركة تأمين الطرف المقابل غير معروفة.",
          },
        },
        {
          id: "r3",
          level: "warning",
          message: {
            en: "Aging exceeds SLA window (72 days vs 60-day target).",
            ar: "تجاوز عمر المطالبة نافذة اتفاقية الخدمة (72 يومًا مقابل هدف 60 يومًا).",
          },
        },
      ],
    },
    auditTrail: [],
  },
];

export function getClaim(id: string): Claim | undefined {
  return CLAIMS.find((c) => c.id === id);
}

export const DA_KPI = {
  p1Critical: CLAIMS.filter((c) => c.priorityScore >= 80).length,
  undisputedUnpaidAed: CLAIMS.reduce(
    (sum, c) => sum + (c.stage !== "settled" && c.stage !== "disputed" ? c.recoveryAmount : 0),
    0,
  ),
  pendingOwnerSplits: 4,
  handlerProductivityPct: 78,
  totalClaims: CLAIMS.length,
  avgReadiness: Math.round(CLAIMS.reduce((sum, c) => sum + c.readiness.value, 0) / CLAIMS.length),
};
