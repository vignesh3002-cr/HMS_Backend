import crypto from "crypto";
import prisma from "../../config/prisma";
import { getBranchTimezone, getTodayIn } from "../../utils/timezone";

const parseDateOnly = (dateStr: string): Date => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
};

const formatDateOnly = (val: Date | string | null | undefined): string | null => {
    if (!val) return null;
    if (typeof val === "string") return val.slice(0, 10);
    return val.toISOString().slice(0, 10);
};

const formatDateInTz = (val: Date | string | null | undefined, tz: string): string | null => {
    if (!val) return null;
    const d = typeof val === "string" ? new Date(val) : val;
    if (isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
};

const FINISHED_ADMIN_STATUSES = new Set(["GIVEN", "SKIPPED", "CANCELLED"]);

const resolveChemoInfusionStatus = (
    cycle: {
        cycle_status?: string | null;
        completion_status?: string | null;
        chemotherapy_plan_order?: Array<{
            order_status?: string | null;
            planned_date?: Date | string | null;
            completed_at?: Date | string | null;
        }>;
        chemotherapy_administration?: Array<{
            administration_date?: Date | string | null;
            administration_status?: string | null;
            infusion_completed?: boolean | null;
        }>;
    } | null | undefined,
    targetDateStr: string,
    tz: string,
    fallbackStatus?: string | null,
): string => {
    if (!cycle) return fallbackStatus ?? "PLANNED";

    const orders = cycle.chemotherapy_plan_order ?? [];
    const admins = cycle.chemotherapy_administration ?? [];

    const dayOrders = orders.filter(
        (o) =>
            formatDateOnly(o.planned_date) === targetDateStr ||
            formatDateInTz(o.completed_at, tz) === targetDateStr
    );
    if (dayOrders.length > 0) {
        if (dayOrders.every((o) => String(o.order_status ?? "").toUpperCase() === "COMPLETED")) {
            return "COMPLETED";
        }
        if (dayOrders.some((o) => String(o.order_status ?? "").toUpperCase() === "COMPLETED")) {
            return "COMPLETED";
        }
    }

    const dayAdmins = admins.filter(
        (a) => formatDateOnly(a.administration_date) === targetDateStr
    );
    if (dayAdmins.length > 0) {
        const allFinished = dayAdmins.every(
            (a) =>
                Boolean(a.infusion_completed) ||
                FINISHED_ADMIN_STATUSES.has(String(a.administration_status ?? "").toUpperCase())
        );
        if (allFinished) return "COMPLETED";
        const anyGiven = dayAdmins.some(
            (a) =>
                Boolean(a.infusion_completed) ||
                FINISHED_ADMIN_STATUSES.has(String(a.administration_status ?? "").toUpperCase())
        );
        if (anyGiven) return "IN_ADMINISTRATION";
        return "PENDING";
    }

    if (
        String(cycle.completion_status ?? "").toUpperCase() === "COMPLETED" ||
        String(cycle.cycle_status ?? "").toUpperCase() === "COMPLETED"
    ) {
        return "COMPLETED";
    }

    if (
        orders.length > 0 &&
        orders.every((o) => String(o.order_status ?? "").toUpperCase() === "COMPLETED")
    ) {
        return "COMPLETED";
    }

    if (orders.some((o) => String(o.order_status ?? "").toUpperCase() === "IN_ADMINISTRATION")) {
        return "IN_ADMINISTRATION";
    }

    return (
        admins[0]?.administration_status ??
        cycle.completion_status ??
        cycle.cycle_status ??
        fallbackStatus ??
        "PLANNED"
    );
};

const formatTimeHHMM = (val: Date | string | null | undefined): string => {
    if (!val) return "";
    if (typeof val === "string") return val.slice(0, 5);
    const iso = val.toISOString();
    return iso.slice(11, 16);
};

const fullPatientName = (p?: {
    patient_first_name?: string | null;
    patient_middle_name?: string | null;
    patient_last_name?: string | null;
} | null) =>
    [p?.patient_first_name, p?.patient_middle_name, p?.patient_last_name]
        .map((s) => (s ?? "").trim())
        .filter(Boolean)
        .join(" ") || "Patient";

export class NurseService {
    async getStationSummary(userId: string, branchId: string, dateStr?: string) {
        const tz = await getBranchTimezone(branchId);
        const targetDateStr =
            dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : getTodayIn(tz);
        const targetDate = parseDateOnly(targetDateStr);

        const me = await prisma.employees.findUnique({
            where: { user_id: userId },
            select: { employee_id: true, first_name: true, last_name: true },
        });
        const myEmployeeId = me?.employee_id ?? null;

        const branchInfo = await prisma.branch.findUnique({
            where: { branch_id: branchId },
            select: {
                branch_id: true,
                branch_name: true,
                branch_area: true,
                branch_code: true,
            },
        });

        // 1. Active shift for today in this branch
        let myShift: {
            roster_id: string;
            shift_code: string;
            shift_name: string | null;
            start_time: string;
            end_time: string;
            role_in_duty: string;
        } | null = null;

        if (myEmployeeId) {
            const roster = await prisma.staff_duty_roster.findFirst({
                where: {
                    employee_id: myEmployeeId,
                    branch_id: branchId,
                    duty_date: targetDate,
                    is_active: true,
                },
                orderBy: { start_time: "asc" },
            });
            if (roster) {
                const shiftMaster = await prisma.branch_shift_master.findUnique({
                    where: {
                        branch_id_shift_code: {
                            branch_id: branchId,
                            shift_code: roster.shift_code,
                        },
                    },
                    select: { shift_name: true },
                });
                myShift = {
                    roster_id: roster.roster_id,
                    shift_code: roster.shift_code,
                    shift_name: shiftMaster?.shift_name ?? roster.shift_code,
                    start_time: formatTimeHHMM(roster.start_time),
                    end_time: formatTimeHHMM(roster.end_time),
                    role_in_duty: roster.role_in_duty,
                };
            } else {
                const dayNames = [
                    "SUNDAY",
                    "MONDAY",
                    "TUESDAY",
                    "WEDNESDAY",
                    "THURSDAY",
                    "FRIDAY",
                    "SATURDAY",
                ];
                const todayName = dayNames[targetDate.getUTCDay()];
                const tpl = await prisma.staff_duty_roster_template.findFirst({
                    where: {
                        employee_id: myEmployeeId,
                        branch_id: branchId,
                        day_of_week: todayName,
                        is_active: true,
                    },
                    orderBy: { start_time: "asc" },
                });
                if (tpl) {
                    const shiftMaster = await prisma.branch_shift_master.findUnique({
                        where: {
                            branch_id_shift_code: {
                                branch_id: branchId,
                                shift_code: tpl.shift_code,
                            },
                        },
                        select: { shift_name: true },
                    });
                    myShift = {
                        roster_id: tpl.template_id,
                        shift_code: tpl.shift_code,
                        shift_name: shiftMaster?.shift_name ?? tpl.shift_code,
                        start_time: formatTimeHHMM(tpl.start_time),
                        end_time: formatTimeHHMM(tpl.end_time),
                        role_in_duty: tpl.role_in_duty,
                    };
                }
            }
        }

        // 2. All OPD appointments for today in this branch
        const appointments = await prisma.appointment_history.findMany({
            where: {
                branch_id: branchId,
                appointment_date: targetDate,
            },
            orderBy: [{ appointment_time: "asc" }, { created_at: "asc" }],
            take: 200,
            select: {
                appointment_id: true,
                appointment_time: true,
                status: true,
                token_number: true,
                chemo_fitness: true,
                Patient_type: true,
                patient_id: true,
                employee_id: true,
                patient_bio_data: {
                    select: {
                        patient_id: true,
                        patient_first_name: true,
                        patient_middle_name: true,
                        patient_last_name: true,
                        patient_gender: true,
                        patient_primary_mobile: true,
                    },
                },
                employees: {
                    select: {
                        employee_id: true,
                        first_name: true,
                        last_name: true,
                    },
                },
                encounter: {
                    select: {
                        encounter_no: true,
                        systolic_bp: true,
                        diastolic_bp: true,
                        pulse: true,
                        temperature: true,
                        spo2: true,
                        respiratory_rate: true,
                        height: true,
                        weight: true,
                        blood_sugar: true,
                        pain_score: true,
                    },
                },
            },
        });

        const opdQueue = appointments.map((a) => {
            const enc = a.encounter;
            const hasVitals = Boolean(
                enc &&
                    (enc.systolic_bp !== null ||
                        enc.pulse !== null ||
                        enc.temperature !== null ||
                        enc.spo2 !== null)
            );
            const doctorName = a.employees
                ? `${a.employees.first_name ?? ""} ${a.employees.last_name ?? ""}`.trim()
                : null;
            const normalizedStatus = String(a.status ?? "SCHEDULED").toUpperCase();
            const waitingCheckIn =
                normalizedStatus === "SCHEDULED" ||
                normalizedStatus === "RESCHEDULED" ||
                normalizedStatus === "CONFIRMED";
            const isCheckedInOrConsulting =
                normalizedStatus === "CHECKED_IN" ||
                normalizedStatus === "IN_CONSULTATION" ||
                normalizedStatus === "IN_PROGRESS";
            return {
                appointment_id: a.appointment_id,
                appointment_no: a.appointment_id,
                appointment_time: formatTimeHHMM(a.appointment_time),
                status: a.status ?? "SCHEDULED",
                token_number: a.token_number,
                patient_id: a.patient_id,
                patient_name: fullPatientName(a.patient_bio_data),
                patient_code: a.patient_id,
                gender: a.patient_bio_data?.patient_gender ?? null,
                mobile: a.patient_bio_data?.patient_primary_mobile ?? null,
                doctor_id: a.employee_id,
                doctor_name: doctorName,
                encounter_no: enc?.encounter_no ?? null,
                has_vitals: hasVitals,
                waiting_checkin: waitingCheckIn,
                needs_vitals: isCheckedInOrConsulting && !hasVitals,
                vitals: enc
                    ? {
                          systolic_bp: enc.systolic_bp,
                          diastolic_bp: enc.diastolic_bp,
                          pulse: enc.pulse,
                          temperature: enc.temperature ? Number(enc.temperature) : null,
                          spo2: enc.spo2,
                          respiratory_rate: enc.respiratory_rate,
                          height: enc.height ? Number(enc.height) : null,
                          weight: enc.weight ? Number(enc.weight) : null,
                          blood_sugar: enc.blood_sugar ? Number(enc.blood_sugar) : null,
                          pain_score: enc.pain_score ? Number(enc.pain_score) : null,
                      }
                    : null,
            };
        });

        // 3. Chemo schedule for today in this branch (by planned/rescheduled/actual date OR linked today's appointment)
        const todayApptIds = appointments.map((a) => a.appointment_id);
        const todayApptByPatient = new Map<string, string>();
        for (const a of appointments) {
            if (a.patient_id && !todayApptByPatient.has(a.patient_id)) {
                todayApptByPatient.set(a.patient_id, a.appointment_id);
            }
        }
        const chemoCycles = await prisma.chemotherapy_cycle.findMany({
            where: {
                deleted_flag: false,
                chemotherapy_plan: { branch_id: branchId },
                OR: [
                    { planned_date: targetDate },
                    { rescheduled_date: targetDate },
                    { actual_date: targetDate },
                    ...(todayApptIds.length > 0
                        ? [{ appointment_id: { in: todayApptIds } }]
                        : []),
                ],
            },
            orderBy: { cycle_number: "asc" },
            take: 40,
            select: {
                chemotherapy_cycle_id: true,
                cycle_number: true,
                cycle_status: true,
                completion_status: true,
                appointment_id: true,
                appointment_history: {
                    select: {
                        appointment_id: true,
                        status: true,
                        chemo_fitness: true,
                    },
                },
                chemotherapy_plan: {
                    select: {
                        chemotherapy_plan_id: true,
                        regimen_name: true,
                        protocol_name: true,
                        patient_id: true,
                        patient_bio_data: {
                            select: {
                                patient_first_name: true,
                                patient_middle_name: true,
                                patient_last_name: true,
                            },
                        },
                    },
                },
                chemotherapy_plan_order: {
                    select: {
                        plan_order_id: true,
                        cycle_day: true,
                        order_status: true,
                        planned_date: true,
                        completed_at: true,
                    },
                    orderBy: { cycle_day: "asc" },
                },
                chemotherapy_administration: {
                    select: {
                        administration_id: true,
                        administration_date: true,
                        administration_status: true,
                        infusion_completed: true,
                    },
                },
                chemotherapy_adverse_event: {
                    select: {
                        adverse_event_id: true,
                    },
                },
                chemotherapy_vitals: {
                    select: {
                        vital_id: true,
                    },
                },
            },
        });

        const chemoQueueMap = new Map<string, any>();

        for (const c of chemoCycles) {
            const adminStatus = resolveChemoInfusionStatus(c, targetDateStr, tz);
            chemoQueueMap.set(c.chemotherapy_plan.chemotherapy_plan_id, {
                chemotherapy_cycle_id: c.chemotherapy_cycle_id,
                chemotherapy_plan_id: c.chemotherapy_plan.chemotherapy_plan_id,
                cycle_number: c.cycle_number,
                patient_id: c.chemotherapy_plan.patient_id,
                patient_name: fullPatientName(c.chemotherapy_plan.patient_bio_data),
                patient_code: c.chemotherapy_plan.patient_id,
                regimen_name: c.chemotherapy_plan.regimen_name,
                protocol_name: c.chemotherapy_plan.protocol_name,
                appointment_id:
                    c.appointment_id ??
                    todayApptByPatient.get(c.chemotherapy_plan.patient_id) ??
                    null,
                appointment_no:
                    c.appointment_history?.appointment_id ??
                    todayApptByPatient.get(c.chemotherapy_plan.patient_id) ??
                    null,
                chemo_fitness: c.appointment_history?.chemo_fitness ?? null,
                administration_status: adminStatus,
                vitals_count: c.chemotherapy_vitals.length,
                adverse_events_count: c.chemotherapy_adverse_event.length,
            });
        }

        // Also include all patients in this branch who have an active chemotherapy plan
        const branchPlans = await prisma.chemotherapy_plan.findMany({
            where: {
                branch_id: branchId,
                deleted_flag: false,
                active_status: 1,
            },
            orderBy: { created_at: "desc" },
            take: 60,
            select: {
                chemotherapy_plan_id: true,
                regimen_name: true,
                protocol_name: true,
                treatment_status: true,
                patient_id: true,
                appointment_id: true,
                patient_bio_data: {
                    select: {
                        patient_first_name: true,
                        patient_middle_name: true,
                        patient_last_name: true,
                    },
                },
                chemotherapy_cycle: {
                    where: { deleted_flag: false },
                    orderBy: { cycle_number: "desc" },
                    take: 1,
                    select: {
                        chemotherapy_cycle_id: true,
                        cycle_number: true,
                        cycle_status: true,
                        completion_status: true,
                        appointment_id: true,
                        appointment_history: {
                            select: {
                                appointment_id: true,
                                chemo_fitness: true,
                            },
                        },
                        chemotherapy_plan_order: {
                            select: {
                                plan_order_id: true,
                                cycle_day: true,
                                order_status: true,
                                planned_date: true,
                                completed_at: true,
                            },
                            orderBy: { cycle_day: "asc" },
                        },
                        chemotherapy_administration: {
                            select: {
                                administration_id: true,
                                administration_date: true,
                                administration_status: true,
                                infusion_completed: true,
                            },
                        },
                        chemotherapy_adverse_event: {
                            select: { adverse_event_id: true },
                        },
                        chemotherapy_vitals: {
                            select: { vital_id: true },
                        },
                    },
                },
            },
        });

        for (const p of branchPlans) {
            if (chemoQueueMap.has(p.chemotherapy_plan_id)) continue;
            const latestCycle = p.chemotherapy_cycle[0];
            const adminStatus = resolveChemoInfusionStatus(
                latestCycle,
                targetDateStr,
                tz,
                p.treatment_status ?? "PLANNED"
            );
            chemoQueueMap.set(p.chemotherapy_plan_id, {
                chemotherapy_cycle_id: latestCycle?.chemotherapy_cycle_id ?? p.chemotherapy_plan_id,
                chemotherapy_plan_id: p.chemotherapy_plan_id,
                cycle_number: latestCycle?.cycle_number ?? 1,
                patient_id: p.patient_id,
                patient_name: fullPatientName(p.patient_bio_data),
                patient_code: p.patient_id,
                regimen_name: p.regimen_name,
                protocol_name: p.protocol_name,
                appointment_id:
                    latestCycle?.appointment_id ??
                    todayApptByPatient.get(p.patient_id) ??
                    null,
                appointment_no:
                    latestCycle?.appointment_history?.appointment_id ??
                    todayApptByPatient.get(p.patient_id) ??
                    null,
                chemo_fitness: latestCycle?.appointment_history?.chemo_fitness ?? null,
                administration_status: adminStatus,
                vitals_count: latestCycle?.chemotherapy_vitals.length ?? 0,
                adverse_events_count: latestCycle?.chemotherapy_adverse_event.length ?? 0,
            });
        }

        const chemoQueueAll = Array.from(chemoQueueMap.values());
        const chemoAllPatientIds = Array.from(
            new Set(chemoQueueAll.map((c) => c.patient_id).filter(Boolean))
        ) as string[];

        // Exclude inpatient-booked chemo patients until their admission is ADMITTED.
        let chemoQueueRaw = chemoQueueAll;
        if (chemoAllPatientIds.length > 0) {
            const branchChemoAdmissions = await prisma.admission.findMany({
                where: {
                    branch_id: branchId,
                    patient_id: { in: chemoAllPatientIds },
                    status: { in: ["ADMITTED", "PLANNED"] },
                },
                select: { patient_id: true, status: true },
            });
            const admittedPatientIds = new Set(
                branchChemoAdmissions
                    .filter((a) => a.status === "ADMITTED")
                    .map((a) => a.patient_id)
            );
            const opdTodayPatientIds = new Set(
                appointments
                    .filter(
                        (a) =>
                            !String(a.Patient_type ?? "").toUpperCase().includes("IPD") &&
                            !["CANCELLED", "NO_SHOW"].includes(
                                String(a.status ?? "").toUpperCase()
                            )
                    )
                    .map((a) => a.patient_id)
            );
            const ipdBookedTodayIds = new Set(
                appointments
                    .filter((a) =>
                        String(a.Patient_type ?? "").toUpperCase().includes("IPD")
                    )
                    .map((a) => a.patient_id)
            );
            const unAdmittedIpdPatientIds = new Set<string>([
                ...branchChemoAdmissions
                    .filter((a) => a.status === "PLANNED")
                    .map((a) => a.patient_id),
                ...ipdBookedTodayIds,
            ]);

            chemoQueueRaw = chemoQueueAll.filter(
                (item) =>
                    admittedPatientIds.has(item.patient_id) ||
                    (opdTodayPatientIds.has(item.patient_id) &&
                        !unAdmittedIpdPatientIds.has(item.patient_id))
            );
        }

        const chemoPatientIds = Array.from(
            new Set(chemoQueueRaw.map((c) => c.patient_id).filter(Boolean))
        ) as string[];

        const encByAppt = new Map<string, any>();
        const latestEncByPatient = new Map<string, any>();
        if (chemoPatientIds.length > 0) {
            const chemoEncounters = await prisma.encounter.findMany({
                where: {
                    patient_id: { in: chemoPatientIds },
                    OR: [
                        { systolic_bp: { not: null } },
                        { pulse: { not: null } },
                        { temperature: { not: null } },
                        { spo2: { not: null } },
                    ],
                },
                orderBy: { encounter_ts: "desc" },
                select: {
                    appointment_id: true,
                    patient_id: true,
                    encounter_no: true,
                    encounter_ts: true,
                    vitals_log: true,
                    systolic_bp: true,
                    diastolic_bp: true,
                    pulse: true,
                    temperature: true,
                    spo2: true,
                    respiratory_rate: true,
                    height: true,
                    weight: true,
                    blood_sugar: true,
                    pain_score: true,
                },
            });
            for (const enc of chemoEncounters) {
                const logEntries = Array.isArray(enc.vitals_log) ? (enc.vitals_log as any[]) : [];
                const recordedOnTargetDate =
                    logEntries.length > 0
                        ? logEntries.some(
                              (v) => formatDateInTz(v?.recorded_at, tz) === targetDateStr
                          )
                        : formatDateInTz(enc.encounter_ts, tz) === targetDateStr;
                if (!recordedOnTargetDate) continue;
                if (enc.appointment_id && !encByAppt.has(enc.appointment_id)) {
                    encByAppt.set(enc.appointment_id, enc);
                }
                if (!latestEncByPatient.has(enc.patient_id)) {
                    latestEncByPatient.set(enc.patient_id, enc);
                }
            }
        }

        const chemoQueue = chemoQueueRaw.map((item) => {
            const enc =
                (item.appointment_id ? encByAppt.get(item.appointment_id) : null) ??
                latestEncByPatient.get(item.patient_id) ??
                null;
            return {
                ...item,
                encounter_no: enc?.encounter_no ?? null,
                has_vitals: Boolean(enc),
                vitals: enc
                    ? {
                          systolic_bp: enc.systolic_bp,
                          diastolic_bp: enc.diastolic_bp,
                          pulse: enc.pulse,
                          temperature: enc.temperature ? Number(enc.temperature) : null,
                          spo2: enc.spo2,
                          respiratory_rate: enc.respiratory_rate,
                          height: enc.height ? Number(enc.height) : null,
                          weight: enc.weight ? Number(enc.weight) : null,
                          blood_sugar: enc.blood_sugar ? Number(enc.blood_sugar) : null,
                          pain_score: enc.pain_score ? Number(enc.pain_score) : null,
                      }
                    : null,
            };
        });

        // 4. Active Inpatients in this branch
        const admissions = await prisma.admission.findMany({
            where: {
                branch_id: branchId,
                status: "ADMITTED",
            },
            orderBy: { admission_date: "desc" },
            take: 60,
            select: {
                admission_id: true,
                ip_number: true,
                admission_type: true,
                admission_date: true,
                is_daycare: true,
                patient_id: true,
                encounter_no: true,
                current_nurse_id: true,
                patient_bio_data: {
                    select: {
                        patient_first_name: true,
                        patient_middle_name: true,
                        patient_last_name: true,
                        patient_gender: true,
                    },
                },
                ward_master: {
                    select: { ward_id: true, ward_name: true },
                },
                bed_master: {
                    select: { bed_id: true, bed_number: true },
                },
                employees_admission_current_assigned_doctor_idToemployees: {
                    select: { first_name: true, last_name: true },
                },
                admission_care_team: {
                    where: { is_active: true },
                    select: {
                        assignment_id: true,
                        employee_id: true,
                        role_in_team: true,
                        handover_notes: true,
                        created_at: true,
                        employees: {
                            select: { first_name: true, last_name: true },
                        },
                    },
                },
                encounter: {
                    select: {
                        encounter_no: true,
                        encounter_ts: true,
                        vitals_log: true,
                        systolic_bp: true,
                        diastolic_bp: true,
                        pulse: true,
                        temperature: true,
                        spo2: true,
                    },
                },
            },
        });

        const inpatientPatientIds = Array.from(
            new Set(admissions.map((a) => a.patient_id).filter(Boolean))
        ) as string[];
        const ipdTodayEncByPatient = new Map<string, any>();
        if (inpatientPatientIds.length > 0) {
            const ipdEncounters = await prisma.encounter.findMany({
                where: {
                    patient_id: { in: inpatientPatientIds },
                    OR: [
                        { systolic_bp: { not: null } },
                        { pulse: { not: null } },
                        { temperature: { not: null } },
                        { spo2: { not: null } },
                    ],
                },
                orderBy: { encounter_ts: "desc" },
                select: {
                    patient_id: true,
                    encounter_no: true,
                    encounter_ts: true,
                    vitals_log: true,
                    systolic_bp: true,
                    diastolic_bp: true,
                    pulse: true,
                    temperature: true,
                    spo2: true,
                },
            });
            for (const enc of ipdEncounters) {
                const logEntries = Array.isArray(enc.vitals_log) ? (enc.vitals_log as any[]) : [];
                const recordedOnTargetDate =
                    logEntries.length > 0
                        ? logEntries.some(
                              (v) => formatDateInTz(v?.recorded_at, tz) === targetDateStr
                          )
                        : formatDateInTz(enc.encounter_ts, tz) === targetDateStr;
                if (!recordedOnTargetDate) continue;
                if (!ipdTodayEncByPatient.has(enc.patient_id)) {
                    ipdTodayEncByPatient.set(enc.patient_id, enc);
                }
            }
        }

        const inpatientQueue = admissions.map((adm) => {
            const dutyNurse = adm.admission_care_team.find(
                (m) => m.role_in_team === "DUTY_NURSE"
            );
            const assignedToMe = Boolean(
                myEmployeeId &&
                    (adm.current_nurse_id === myEmployeeId ||
                        adm.admission_care_team.some((m) => m.employee_id === myEmployeeId))
            );
            const doc = adm.employees_admission_current_assigned_doctor_idToemployees;

            const admEnc = adm.encounter;
            const admHasAnyVital = Boolean(
                admEnc &&
                    (admEnc.systolic_bp !== null ||
                        admEnc.pulse !== null ||
                        admEnc.temperature !== null ||
                        admEnc.spo2 !== null)
            );
            const admLogEntries = Array.isArray(admEnc?.vitals_log)
                ? (admEnc!.vitals_log as any[])
                : [];
            const admRecordedToday =
                admHasAnyVital &&
                (admLogEntries.length > 0
                    ? admLogEntries.some(
                          (v) => formatDateInTz(v?.recorded_at, tz) === targetDateStr
                      )
                    : formatDateInTz(admEnc?.encounter_ts, tz) === targetDateStr);

            const vitalsEnc = admRecordedToday
                ? admEnc
                : ipdTodayEncByPatient.get(adm.patient_id) ?? null;
            const hasVitals = Boolean(vitalsEnc);

            return {
                admission_id: adm.admission_id,
                ip_number: adm.ip_number,
                admission_type: adm.admission_type,
                admission_date: adm.admission_date,
                is_daycare: adm.is_daycare,
                patient_id: adm.patient_id,
                patient_name: fullPatientName(adm.patient_bio_data),
                patient_code: adm.patient_id,
                gender: adm.patient_bio_data?.patient_gender ?? null,
                ward_name: adm.ward_master?.ward_name ?? null,
                bed_number: adm.bed_master?.bed_number ?? null,
                doctor_name: doc ? `${doc.first_name ?? ""} ${doc.last_name ?? ""}`.trim() : null,
                duty_nurse_name: dutyNurse?.employees
                    ? `${dutyNurse.employees.first_name ?? ""} ${dutyNurse.employees.last_name ?? ""}`.trim()
                    : null,
                handover_notes: dutyNurse?.handover_notes ?? null,
                encounter_no: adm.encounter_no ?? vitalsEnc?.encounter_no ?? null,
                assigned_to_me: assignedToMe,
                has_vitals: hasVitals,
                latest_vitals: vitalsEnc
                    ? {
                          systolic_bp: vitalsEnc.systolic_bp,
                          diastolic_bp: vitalsEnc.diastolic_bp,
                          pulse: vitalsEnc.pulse,
                          temperature: vitalsEnc.temperature
                              ? Number(vitalsEnc.temperature)
                              : null,
                          spo2: vitalsEnc.spo2,
                      }
                    : null,
            };
        });

        // 5. Pending Lab Orders in this branch
        const labOrders = await prisma.lab_order.findMany({
            where: {
                branch_id: branchId,
                order_status: {
                    in: ["Ordered", "ORDERED", "Sample Collected", "SAMPLE_COLLECTED", "Pending", "PENDING"],
                },
            },
            orderBy: { order_datetime: "desc" },
            take: 25,
            select: {
                lab_order_id: true,
                order_status: true,
                priority: true,
                order_datetime: true,
                appointment_history: {
                    select: {
                        patient_id: true,
                        patient_bio_data: {
                            select: {
                                patient_first_name: true,
                                patient_middle_name: true,
                                patient_last_name: true,
                            },
                        },
                    },
                },
                lab_order_item: {
                    select: { id: true },
                },
            },
        });

        const labQueue = labOrders.map((lo) => ({
            lab_order_id: lo.lab_order_id,
            order_status: lo.order_status,
            priority: lo.priority,
            order_datetime: lo.order_datetime,
            patient_id: lo.appointment_history?.patient_id ?? null,
            patient_name: fullPatientName(lo.appointment_history?.patient_bio_data),
            patient_code: lo.appointment_history?.patient_id ?? null,
            item_count: lo.lab_order_item.length,
        }));

        const waitingCheckIn = opdQueue.filter((o) => o.waiting_checkin).length;
        const awaitingVitals = opdQueue.filter((o) => o.needs_vitals).length;
        const checkedInToday = opdQueue.filter(
            (o) =>
                o.status === "CHECKED_IN" ||
                o.status === "IN_CONSULTATION" ||
                o.status === "IN_PROGRESS"
        ).length;
        const chemoCompleted = chemoQueue.filter((c) =>
            String(c.administration_status).toUpperCase().includes("COMPLET")
        ).length;
        const assignedToMe = inpatientQueue.filter((i) => i.assigned_to_me).length;

        const chemoPendingAdmin = chemoQueue.filter((c) => {
            const st = String(c.administration_status).toUpperCase();
            return !st.includes("COMPLET") && !st.includes("CANCEL");
        }).length;

        return {
            date: targetDateStr,
            branchId,
            branch: branchInfo,
            myEmployeeId,
            myShift,
            counts: {
                totalAppointmentsToday: opdQueue.length,
                waitingCheckIn,
                awaitingVitals,
                checkedInToday,
                chemoToday: chemoQueue.length,
                chemoPendingAdmin,
                chemoCompleted,
                branchInpatients: inpatientQueue.length,
                assignedToMe,
                pendingLabs: labQueue.length,
            },
            opdQueue,
            chemoQueue,
            inpatientQueue,
            labQueue,
        };
    }

    async saveHandover(
        userId: string,
        branchId: string,
        admissionId: string,
        handoverNotes: string
    ) {
        const adm = await prisma.admission.findUnique({
            where: { admission_id: admissionId },
            select: { admission_id: true, branch_id: true, status: true },
        });
        if (!adm) {
            throw new Error("Admission not found");
        }
        if (adm.branch_id !== branchId) {
            throw new Error("Forbidden. You don't have access to this branch.");
        }

        const me = await prisma.employees.findUnique({
            where: { user_id: userId },
            select: { employee_id: true, first_name: true, last_name: true },
        });

        const existing = await prisma.admission_care_team.findFirst({
            where: {
                admission_id: admissionId,
                role_in_team: "DUTY_NURSE",
                is_active: true,
            },
        });

        if (existing) {
            return prisma.admission_care_team.update({
                where: { id: existing.id },
                data: { handover_notes: handoverNotes },
                select: {
                    assignment_id: true,
                    admission_id: true,
                    handover_notes: true,
                },
            });
        }

        if (!me?.employee_id) {
            throw new Error("Employee profile not found for current nurse");
        }

        return prisma.admission_care_team.create({
            data: {
                assignment_id: `CT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
                admission_id: admissionId,
                employee_id: me.employee_id,
                role_in_team: "DUTY_NURSE",
                is_active: true,
                handover_notes: handoverNotes,
                assigned_by: me.employee_id,
            },
            select: {
                assignment_id: true,
                admission_id: true,
                handover_notes: true,
            },
        });
    }

    async getPrescribedMedications(branchId: string, patientId: string) {
        const patient = await prisma.patient_bio_data.findUnique({
            where: { patient_id: patientId },
            select: { patient_id: true, branch_id: true },
        });
        if (!patient) {
            throw new Error("Patient not found");
        }
        if (patient.branch_id && patient.branch_id !== branchId) {
            throw new Error("Forbidden. You don't have access to this branch.");
        }

        const prescriptions = await prisma.prescription.findMany({
            where: {
                branch_id: branchId,
                patient_history: { patient_id: patientId },
                OR: [
                    { prescription_status: null },
                    { prescription_status: { not: "CANCELLED" } },
                ],
            },
            orderBy: { prescription_date: "desc" },
            take: 20,
            select: {
                prescription_id: true,
                prescription_date: true,
                prescription_type: true,
                prescription_status: true,
                encounter_no: true,
                advice: true,
                employees: {
                    select: { first_name: true, last_name: true },
                },
                prescription_items: {
                    select: {
                        prescription_item_id: true,
                        medicine_id: true,
                        drug_name: true,
                        dosage: true,
                        frequency: true,
                        days: true,
                        unit: true,
                        duration: true,
                        quantity: true,
                        route: true,
                        before_after_food: true,
                        morning: true,
                        afternoon: true,
                        night: true,
                        instruction: true,
                        medicine_master: {
                            select: {
                                medicine_name: true,
                                generic_name: true,
                            },
                        },
                    },
                },
            },
        });

        const encounters = await prisma.encounter.findMany({
            where: { patient_id: patientId, branch_id: branchId },
            orderBy: { encounter_ts: "desc" },
            take: 10,
            select: {
                encounter_no: true,
                general_examination_others: true,
            },
        });

        const administrations: Record<string, any> = {};
        for (const enc of encounters) {
            const others = enc.general_examination_others as Record<string, any> | null;
            const medMap = others?.medication_administrations;
            if (medMap && typeof medMap === "object") {
                for (const [itemId, entry] of Object.entries(medMap)) {
                    if (!administrations[itemId]) {
                        administrations[itemId] = entry;
                    }
                }
            }
        }

        return {
            prescriptions: prescriptions.map((rx) => ({
                prescription_id: rx.prescription_id,
                prescription_date: rx.prescription_date,
                prescription_type: rx.prescription_type,
                prescription_status: rx.prescription_status,
                encounter_no: rx.encounter_no,
                advice: rx.advice,
                doctor_name: rx.employees
                    ? `${rx.employees.first_name ?? ""} ${rx.employees.last_name ?? ""}`.trim()
                    : null,
                items: rx.prescription_items.map((item) => ({
                    prescription_item_id: item.prescription_item_id,
                    medicine_name:
                        item.drug_name ||
                        item.medicine_master?.medicine_name ||
                        "Medication",
                    generic_name: item.medicine_master?.generic_name ?? null,
                    dosage: item.dosage,
                    unit: item.unit,
                    frequency: item.frequency,
                    days: item.days,
                    duration: item.duration,
                    quantity: item.quantity,
                    route: item.route,
                    before_after_food: item.before_after_food,
                    morning: Boolean(item.morning),
                    afternoon: Boolean(item.afternoon),
                    night: Boolean(item.night),
                    instruction: item.instruction,
                })),
            })),
            administrations,
        };
    }

    async administerPrescribedMedication(
        userId: string,
        branchId: string,
        payload: {
            patient_id: string;
            prescription_item_id: string;
            encounter_no?: string | null;
            status: "GIVEN" | "SKIPPED" | "PENDING";
            notes?: string;
        }
    ) {
        const me = await prisma.employees.findUnique({
            where: { user_id: userId },
            select: { employee_id: true, first_name: true, last_name: true },
        });
        const nurseName = me
            ? `${me.first_name ?? ""} ${me.last_name ?? ""}`.trim() || "Nurse"
            : "Nurse";

        let targetEncounter = payload.encounter_no
            ? await prisma.encounter.findUnique({
                  where: { encounter_no: payload.encounter_no },
                  select: {
                      encounter_id: true,
                      encounter_no: true,
                      branch_id: true,
                      general_examination_others: true,
                  },
              })
            : null;

        if (!targetEncounter) {
            targetEncounter = await prisma.encounter.findFirst({
                where: { patient_id: payload.patient_id, branch_id: branchId },
                orderBy: { encounter_ts: "desc" },
                select: {
                    encounter_id: true,
                    encounter_no: true,
                    branch_id: true,
                    general_examination_others: true,
                },
            });
        }

        if (!targetEncounter) {
            throw new Error("No clinical encounter found for this patient in your branch.");
        }
        if (targetEncounter.branch_id !== branchId) {
            throw new Error("Forbidden. You don't have access to this branch.");
        }

        const existingOthers =
            targetEncounter.general_examination_others &&
            typeof targetEncounter.general_examination_others === "object" &&
            !Array.isArray(targetEncounter.general_examination_others)
                ? (targetEncounter.general_examination_others as Record<string, any>)
                : {};

        const existingAdmins =
            existingOthers.medication_administrations &&
            typeof existingOthers.medication_administrations === "object"
                ? { ...existingOthers.medication_administrations }
                : {};

        const entry = {
            status: payload.status,
            notes: payload.notes?.trim() || null,
            administered_by: me?.employee_id ?? userId,
            administered_name: nurseName,
            administered_at: new Date().toISOString(),
        };

        existingAdmins[payload.prescription_item_id] = entry;

        await prisma.encounter.update({
            where: { encounter_id: targetEncounter.encounter_id },
            data: {
                general_examination_others: {
                    ...existingOthers,
                    medication_administrations: existingAdmins,
                },
            },
        });

        return {
            prescription_item_id: payload.prescription_item_id,
            ...entry,
        };
    }

    async getMySchedule(
        userId: string,
        branchId: string,
        fromDateStr?: string,
        toDateStr?: string
    ) {
        const tz = await getBranchTimezone(branchId);
        const todayStr = getTodayIn(tz);
        const startStr =
            fromDateStr && /^\d{4}-\d{2}-\d{2}$/.test(fromDateStr)
                ? fromDateStr
                : todayStr;
        const startDate = parseDateOnly(startStr);
        const defaultEndDate = new Date(startDate.getTime() + 13 * 86_400_000);
        const parsedEnd =
            toDateStr && /^\d{4}-\d{2}-\d{2}$/.test(toDateStr)
                ? parseDateOnly(toDateStr)
                : defaultEndDate;
        const maxEndDate = new Date(startDate.getTime() + 30 * 86_400_000);
        const endDate =
            parsedEnd >= startDate && parsedEnd <= maxEndDate
                ? parsedEnd
                : defaultEndDate;
        const endStr = endDate.toISOString().slice(0, 10);

        const [branchInfo, me] = await Promise.all([
            prisma.branch.findUnique({
                where: { branch_id: branchId },
                select: {
                    branch_id: true,
                    branch_name: true,
                    branch_area: true,
                    branch_code: true,
                },
            }),
            prisma.employees.findUnique({
                where: { user_id: userId },
                select: { employee_id: true, first_name: true, last_name: true },
            }),
        ]);

        const dayNames = [
            "SUNDAY",
            "MONDAY",
            "TUESDAY",
            "WEDNESDAY",
            "THURSDAY",
            "FRIDAY",
            "SATURDAY",
        ];

        const buildEmptyDays = () => {
            const list: {
                date: string;
                day_of_week: string;
                is_today: boolean;
                shifts: any[];
            }[] = [];
            for (
                let t = startDate.getTime();
                t <= endDate.getTime();
                t += 86_400_000
            ) {
                const d = new Date(t);
                const iso = d.toISOString().slice(0, 10);
                list.push({
                    date: iso,
                    day_of_week: dayNames[d.getUTCDay()],
                    is_today: iso === todayStr,
                    shifts: [],
                });
            }
            return list;
        };

        if (!me?.employee_id) {
            return {
                today: todayStr,
                startDate: startStr,
                endDate: endStr,
                branch: branchInfo,
                days: buildEmptyDays(),
                weeklyTemplates: [],
            };
        }

        const [shiftMasters, rosterRows, templateRows, legacyScheduleRows] = await Promise.all([
            prisma.branch_shift_master.findMany({
                where: { branch_id: branchId },
                select: { shift_code: true, shift_name: true },
            }),
            prisma.staff_duty_roster.findMany({
                where: {
                    employee_id: me.employee_id,
                    branch_id: branchId,
                    is_active: true,
                    duty_date: { gte: startDate, lte: endDate },
                },
                orderBy: [{ duty_date: "asc" }, { start_time: "asc" }],
            }),
            prisma.staff_duty_roster_template.findMany({
                where: {
                    employee_id: me.employee_id,
                    branch_id: branchId,
                    is_active: true,
                },
                orderBy: [{ day_of_week: "asc" }, { start_time: "asc" }],
            }),
            prisma.doctor_schedule.findMany({
                where: {
                    employee_id: me.employee_id,
                    branch_id: branchId,
                    is_active: true,
                },
                orderBy: [{ day_of_week: "asc" }, { start_time: "asc" }],
            }),
        ]);

        const shiftNameMap = new Map(
            shiftMasters.map((s) => [s.shift_code, s.shift_name])
        );

        const rosterByDate = new Map<string, any[]>();
        for (const r of rosterRows) {
            const iso = r.duty_date.toISOString().slice(0, 10);
            const arr = rosterByDate.get(iso) ?? [];
            arr.push({
                id: r.roster_id,
                shift_code: r.shift_code,
                shift_name: shiftNameMap.get(r.shift_code) ?? r.shift_code,
                start_time: formatTimeHHMM(r.start_time),
                end_time: formatTimeHHMM(r.end_time),
                role_in_duty: r.role_in_duty,
                source: "ROSTER" as const,
                notes: r.notes,
            });
            rosterByDate.set(iso, arr);
        }

        const templateByDay = new Map<string, any[]>();
        for (const t of templateRows) {
            const dayKey = String(t.day_of_week).toUpperCase();
            const arr = templateByDay.get(dayKey) ?? [];
            arr.push({
                id: t.template_id,
                shift_code: t.shift_code,
                shift_name: shiftNameMap.get(t.shift_code) ?? t.shift_code,
                start_time: formatTimeHHMM(t.start_time),
                end_time: formatTimeHHMM(t.end_time),
                role_in_duty: t.role_in_duty,
                source: "TEMPLATE" as const,
                notes: null,
            });
            templateByDay.set(dayKey, arr);
        }

        if (templateRows.length === 0 && legacyScheduleRows.length > 0) {
            for (const s of legacyScheduleRows) {
                const dayKey = String(s.day_of_week).toUpperCase();
                const arr = templateByDay.get(dayKey) ?? [];
                arr.push({
                    id: String(s.schedule_id),
                    shift_code: s.shift_name || "SHIFT",
                    shift_name: s.shift_name || "Working Hours",
                    start_time: formatTimeHHMM(s.start_time),
                    end_time: formatTimeHHMM(s.end_time),
                    role_in_duty: "DUTY_NURSE",
                    source: "TEMPLATE" as const,
                    notes: null,
                });
                templateByDay.set(dayKey, arr);
            }
        }

        const days = buildEmptyDays().map((day) => {
            const rostered = rosterByDate.get(day.date);
            const shifts =
                rostered && rostered.length > 0
                    ? rostered
                    : templateByDay.get(day.day_of_week) ?? [];
            return { ...day, shifts };
        });

        return {
            today: todayStr,
            startDate: startStr,
            endDate: endStr,
            branch: branchInfo,
            days,
            weeklyTemplates: templateRows.map((t) => ({
                template_id: t.template_id,
                day_of_week: t.day_of_week,
                shift_code: t.shift_code,
                shift_name: shiftNameMap.get(t.shift_code) ?? t.shift_code,
                start_time: formatTimeHHMM(t.start_time),
                end_time: formatTimeHHMM(t.end_time),
                role_in_duty: t.role_in_duty,
            })),
        };
    }
}
