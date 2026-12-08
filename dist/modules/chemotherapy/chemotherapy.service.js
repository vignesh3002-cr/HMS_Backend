"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChemotherapyService = void 0;
const XLSX = __importStar(require("xlsx"));
const crypto_1 = __importDefault(require("crypto"));
const prisma_1 = __importDefault(require("../../config/prisma"));
const idGenerator_1 = require("../../utils/idGenerator");
const roles_1 = require("../../permissions/roles");
const chemotherapy_repository_1 = require("./chemotherapy.repository");
const oncology_repository_1 = require("../oncology/oncology.repository");
const chemotherapy_constants_1 = require("./chemotherapy.constants");
const appointment_utils_1 = require("../appointment/appointment.utils");
const timezone_1 = require("../../utils/timezone");
const audit_service_1 = require("../audit/audit.service");
const audit_types_1 = require("../audit/audit.types");
const chemotherapy_schedule_1 = require("./chemotherapy.schedule");
function isPlanStatus(value) {
    return Object.values(chemotherapy_constants_1.PLAN_STATUS).includes(value);
}
function isCycleStatus(value) {
    return Object.values(chemotherapy_constants_1.CYCLE_STATUS).includes(value);
}
function diagnosedCancers(staging) {
    return [
        {
            cancer_type_id: staging.cancer_type_id,
            cancer_subtype_id: staging.cancer_subtype_id,
            cancer_type: staging.cancer_types.cancer_type,
            cancer_subtype: staging.histopathology || staging.cancer_subtypes.subtype_name
        },
        ...(staging.oncology_staging_additional_cancers ?? []).map((extra) => ({
            cancer_type_id: extra.cancer_type_id,
            cancer_subtype_id: extra.cancer_subtype_id,
            cancer_type: extra.cancer_types.cancer_type,
            cancer_subtype: extra.histopathology || extra.cancer_subtypes?.subtype_name || null
        }))
    ];
}
function protocolLinks(protocol) {
    return [
        { cancer_type_id: protocol.cancer_type_id, subtype_id: protocol.subtype_id },
        ...(protocol.chemotherapy_protocol_cancers ?? [])
    ];
}
// The diagnosed cancer a protocol treats (primary cancer first): the
// protocol's own cancer type or one of its chemotherapy_protocol_cancers
// links, for that cancer's subtype, type-wide (null subtype), or any subtype
// when no histopathology was picked for that cancer. Same rule the Protocol
// dropdown lists by (ChemotherapyRepository.listRegimenProtocols).
function findProtocolCancer(protocol, cancers) {
    const links = protocolLinks(protocol);
    return cancers.find((cancer) => links.some((link) => link.cancer_type_id === cancer.cancer_type_id &&
        (!link.subtype_id || !cancer.cancer_subtype_id || link.subtype_id === cancer.cancer_subtype_id))) ?? null;
}
function appendNote(existing, note) {
    if (!note) {
        return existing ?? null;
    }
    return existing ? `${existing}\n${note}` : note;
}
// One plan item row. A drug is a medicine_master entry or, with no
// medicine_id, the name the doctor typed. A cycle day order's rows are
// that day's drugs, so their administration_day is the order's day.
function planItemCreateData(planId, itemId, item, actingUserId, order) {
    return {
        chemotherapy_plan_item_id: itemId,
        chemotherapy_plan_id: planId,
        plan_order_id: order?.plan_order_id ?? null,
        medicine_id: item.medicine_id || null,
        drug_name: item.medicine_id ? null : item.drug_name?.trim() || null,
        drug_role: item.drug_role ?? "PRIMARY",
        drug_sequence: item.drug_sequence,
        drug_type: item.drug_type ?? null,
        protocol_dose: item.dosage ?? null,
        protocol_dose_unit: item.dosage_unit ?? null,
        dose_calculation_method: item.dose_calculation_method ?? null,
        calculated_dose: item.calculated_dose ?? null,
        calculated_dose_unit: item.calculated_dose_unit ?? null,
        administration_route: item.administration_route ?? null,
        formulation: item.formulation ?? null,
        infusion_type: item.infusion_type ?? null,
        infusion_duration_minutes: item.infusion_duration_minutes ?? null,
        infusion_rate: item.infusion_rate ?? null,
        dilution_solution: item.dilution_solution ?? null,
        dilution_volume: item.dilution_volume ?? null,
        administration_day: order ? order.cycle_day : item.administration_day ?? null,
        cycle_day: item.cycle_day ?? null,
        frequency: item.frequency ?? null,
        timing_relative_to_primary: item.timing_relative_to_primary ?? null,
        administration_detail: item.administration_detail ?? null,
        maximum_dose: item.maximum_dose ?? null,
        minimum_dose: item.minimum_dose ?? null,
        dose_required: item.dose_required ?? true,
        remarks: item.remarks ?? null,
        duration: item.duration ?? null,
        created_by: actingUserId
    };
}
function planHydrationCreateData(planId, hydrationId, index, row, actingUserId) {
    return {
        plan_hydration_id: hydrationId,
        chemotherapy_plan_id: planId,
        source_dilution_id: row.source_dilution_id ?? null,
        hydration_stage: row.hydration_stage,
        agent_name: row.agent_name ?? null,
        diluent: row.diluent ?? null,
        dilution_volume: row.dilution_volume ?? null,
        dilution_volume_unit: row.dilution_volume_unit ?? null,
        guidance: row.guidance ?? null,
        display_order: index + 1,
        created_by: actingUserId
    };
}
function normalizedMedicineText(value) {
    return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function scoreMedicineMatch(target, mapping) {
    if (target.medicine_id === mapping.medicine_id) {
        return 10000;
    }
    const targetName = normalizedMedicineText(target.medicine_name);
    const mappingName = normalizedMedicineText(mapping.medicine_name);
    const targetGeneric = normalizedMedicineText(target.generic_name);
    const mappingGeneric = normalizedMedicineText(mapping.generic_name);
    if (mappingName && targetName === mappingName) {
        return 3000 + mappingName.length;
    }
    if (mappingName.length >= 4 && targetName.includes(mappingName)) {
        return 2000 + mappingName.length;
    }
    if (mappingGeneric && targetGeneric === mappingGeneric) {
        return 1000 + mappingGeneric.length;
    }
    if (mappingGeneric.length >= 4 && targetName.includes(mappingGeneric)) {
        return 900 + mappingGeneric.length;
    }
    return 0;
}
function normalizedInvestigationKey(row) {
    const name = row.investigation_name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const identity = row.investigation_category === chemotherapy_constants_1.PLAN_INVESTIGATION_CATEGORY.LAB && row.lab_test_id
        ? row.lab_test_id
        : name;
    return `${row.investigation_category}:${identity}`.slice(0, 220);
}
function planInvestigationCreateData(planId, investigationId, index, row, actingUserId, planOrderId, carried) {
    /* A row already ordered earlier keeps its ORDERED status / lab links when
       the tab is saved again with the same (often stale) PLANNED row: the
       status only changes through the explicit status endpoint. */
    const incomingStatus = row.item_status ?? null;
    const itemStatus = carried?.item_status === chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.ORDERED
        && (!incomingStatus || incomingStatus === chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.PLANNED)
        ? chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.ORDERED
        : incomingStatus ?? chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.PLANNED;
    return {
        investigation_id: investigationId,
        plan_order_id: planOrderId,
        chemotherapy_plan_id: planId,
        lab_test_id: row.investigation_category === chemotherapy_constants_1.PLAN_INVESTIGATION_CATEGORY.LAB ? row.lab_test_id || null : null,
        investigation_name: row.investigation_name.trim(),
        investigation_category: row.investigation_category,
        investigation_type: row.investigation_type?.trim() || null,
        source_medicine_ids: row.source_medicine_ids?.trim() || null,
        source_drug_names: row.source_drug_names?.trim() || null,
        source_test_text: row.source_test_text?.trim() || null,
        monitoring_phase: row.monitoring_phase?.trim() || "BASELINE",
        priority: row.priority?.trim() || "Normal",
        target_date: row.target_date ? new Date(row.target_date) : null,
        clinical_notes: row.clinical_notes?.trim() || null,
        item_status: itemStatus,
        lab_order_id: row.lab_order_id?.trim() || carried?.lab_order_id || null,
        lab_order_item_id: row.lab_order_item_id?.trim() || carried?.lab_order_item_id || null,
        display_order: index + 1,
        normalized_key: normalizedInvestigationKey(row),
        created_by: actingUserId
    };
}
// A protocol's items as plan items - the plan's one-time baseline copy.
function protocolPlanItems(protocol) {
    return protocol.chemotherapy_regimen_protocol_items.map((item) => ({
        medicine_id: item.medicine_id,
        drug_role: item.drug_role,
        drug_sequence: item.drug_sequence,
        drug_type: item.drug_type,
        dosage: item.dosage != null ? Number(item.dosage) : null,
        dosage_unit: item.dosage_unit,
        administration_route: item.administration_route,
        infusion_type: item.infusion_type,
        infusion_duration_minutes: item.infusion_duration_minutes,
        administration_day: item.administration_day,
        cycle_day: item.cycle_day,
        frequency: item.frequency,
        timing_relative_to_primary: item.timing_relative_to_primary,
        administration_detail: item.administration_detail,
        dose_calculation_method: item.dose_calculation_method,
        remarks: item.remarks
    }));
}
// The plan's current cycle day order. On an open plan: the first still
// ORDERED day (the one being ordered) whose cycle isn't closed, else the
// latest IN_ADMINISTRATION day (being given) on an open cycle. Otherwise -
// and always on a closed plan - the latest COMPLETED one. Orders come
// sorted by cycle, day.
function pickCurrentOrder(orders, planOpen) {
    const onOpenCycle = (order) => !chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(order.chemotherapy_cycle?.cycle_status);
    const open = planOpen
        ? orders.find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED && onOpenCycle(order))
            ?? [...orders].reverse().find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION && onOpenCycle(order))
        : undefined;
    return open
        ?? [...orders].reverse().find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED)
        ?? null;
}
// Today's date in the branch's own IANA zone (branch.timezone) for @db.Date
// columns - never a hardcoded offset, so DST zones get their own correct day.
function todayInTz(tz) {
    return (0, appointment_utils_1.parseDateOnly)((0, timezone_1.getTodayIn)(tz));
}
function addDays(date, days) {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + days);
    return next;
}
function toNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}
// The calendar date of a timestamp in the given IANA zone, as YYYY-MM-DD.
function dateOfInTz(value, tz) {
    return (0, timezone_1.getDateIn)(tz, value);
}
function dateOnly(value) {
    return value ? value.toISOString().slice(0, 10) : null;
}
function personName(person) {
    const name = [person?.first_name, person?.last_name].filter(Boolean).join(" ").trim();
    return name || null;
}
// The next legal cycle status on the way to target (COMPLETED goes via
// APPROVED and IN_PROGRESS; DELAYED resumes via APPROVED).
function nextCycleStepTowards(current, target) {
    const path = [chemotherapy_constants_1.CYCLE_STATUS.APPROVED, chemotherapy_constants_1.CYCLE_STATUS.IN_PROGRESS, chemotherapy_constants_1.CYCLE_STATUS.COMPLETED];
    const allowed = chemotherapy_constants_1.CYCLE_STATUS_TRANSITIONS[current] ?? [];
    const stopAt = path.indexOf(target);
    return path.find((status, index) => index <= stopAt && allowed.includes(status)) ?? null;
}
function openPlanMessage(plan) {
    const where = plan.branch?.branch_name ? ` at ${plan.branch.branch_name}` : "";
    return `This patient already has an open chemotherapy plan (${plan.chemotherapy_plan_id}${plan.regimen_name ? `, ${plan.regimen_name}` : ""}, ${plan.treatment_status}${where}). ` +
        "A new plan can be started once its last cycle day is completed, or after it is discontinued or cancelled.";
}
// The adverse-event fields an edit may change (updateAdverseEvent).
const ADVERSE_EVENT_TEXT_FIELDS = [
    "adverse_event_category", "ctcae_grade", "reaction_grade", "severity",
    "reaction_description", "medication_given", "doctor_action",
    "nursing_action", "remarks"
];
const ADVERSE_EVENT_BOOLEAN_FIELDS = [
    "nausea", "vomiting", "diarrhea", "constipation", "mucositis", "fever",
    "fatigue", "neuropathy", "alopecia", "skin_rash", "anemia", "neutropenia",
    "thrombocytopenia", "infection", "bleeding", "pain",
    "treatment_interrupted", "treatment_stopped", "hospitalization_required",
    "icu_required", "emergency_medication_given", "dose_modified",
    "dose_reduced", "dose_delayed", "resolved"
];
// A cycle day's planned date from the plan's schedule (null when the plan
// has none yet).
const plannedDateOf = (schedule, cycleNumber, cycleDay) => schedule.find((row) => row.cycle_number === cycleNumber && row.cycle_day === cycleDay)?.planned_date ?? null;
class ChemotherapyService {
    repository = new chemotherapy_repository_1.ChemotherapyRepository();
    oncologyRepository = new oncology_repository_1.OncologyRepository();
    // ---------------------------------------------------------------
    // "Others" medication support - the UI may send a typed drug name
    // as medicine_id. Resolve it to a real catalog row: reuse by id,
    // reuse by name, else create a medicine_master row (existing
    // columns only - no schema change).
    // ---------------------------------------------------------------
    async resolveMedicineId(rawId, meta) {
        const raw = (rawId ?? "").trim();
        if (!raw)
            return null;
        const byId = await this.repository.findMedicineById(raw);
        if (byId) {
            if (meta?.genericName &&
                meta.genericName.trim() &&
                meta.genericName.trim() !== (byId.generic_name || byId.medicine_name)) {
                await this.catalogMedicineGeneric(byId.medicine_id, meta.genericName.trim(), { form: meta?.form, drugRole: meta?.drugRole }, "SYSTEM");
            }
            return byId.medicine_id;
        }
        const byName = await this.repository.findMedicineByName(raw);
        if (byName)
            return byName.medicine_id;
        const created = await this.repository.createMedicineFromProtocol({
            name: meta?.medicineName || raw,
            genericName: meta?.genericName || raw,
            form: meta?.form,
            brand: meta?.brand,
            drugRole: meta?.drugRole
        });
        return created.medicine_id;
    }
    async resolveItemGenericName(medicineId) {
        const id = (medicineId ?? "").trim();
        if (!id)
            return null;
        const medicine = await this.repository.findMedicineById(id);
        return medicine?.generic_name ?? null;
    }
    async resolveDtoMedicines(dto) {
        if (!dto || typeof dto !== "object")
            return;
        if (dto.medicine_id) {
            dto.medicine_id = (await this.resolveMedicineId(dto.medicine_id, {
                form: dto.drug_type || dto.form,
                brand: dto.drug_brand_name,
                genericName: dto.generic_name,
                medicineName: dto.medicine_name,
                drugRole: dto.drug_role
            })) ?? dto.medicine_id;
        }
        if (Array.isArray(dto.items)) {
            for (const item of dto.items) {
                if (!item || typeof item !== "object")
                    continue;
                if (item.medicine_id) {
                    item.medicine_id = (await this.resolveMedicineId(item.medicine_id, {
                        form: item.drug_type || item.form,
                        brand: item.drug_brand_name,
                        genericName: item.generic_name,
                        medicineName: item.medicine_name,
                        drugRole: item.drug_role
                    })) ?? item.medicine_id;
                }
                if (Array.isArray(item.dilutions)) {
                    for (const d of item.dilutions) {
                        if (d && d.medicine_id) {
                            d.medicine_id = (await this.resolveMedicineId(d.medicine_id, {
                                form: d.form,
                                brand: d.drug_brand_name,
                                drugRole: "DILUTION"
                            })) ?? d.medicine_id;
                        }
                    }
                }
            }
        }
        if (Array.isArray(dto.dilutions)) {
            for (const d of dto.dilutions) {
                if (d && d.medicine_id) {
                    d.medicine_id = (await this.resolveMedicineId(d.medicine_id, {
                        form: d.form,
                        brand: d.drug_brand_name,
                        genericName: d.generic_name,
                        medicineName: d.medicine_name,
                        drugRole: "DILUTION"
                    })) ?? d.medicine_id;
                }
            }
        }
        if (Array.isArray(dto.discharge_instructions)) {
            for (const ins of dto.discharge_instructions) {
                if (ins && ins.medicine_id) {
                    ins.medicine_id = (await this.resolveMedicineId(ins.medicine_id, {
                        form: ins.drug_type || ins.form,
                        brand: ins.drug_brand_name,
                        genericName: ins.generic_name,
                        medicineName: ins.medicine_name,
                        drugRole: "DISCHARGE"
                    })) ?? ins.medicine_id;
                }
            }
        }
    }
    // ---------------------------------------------------------------
    // Plan preview - lets a doctor see the computed suggested_therapy
    // (which may legitimately be null outside Breast/Lung) before they
    // decide whether to confirm it and create the plan.
    // ---------------------------------------------------------------
    async previewPlan(stagingDetailId, organizationId) {
        const staging = await this.repository_findStagingDetailOrThrow(stagingDetailId);
        // Surfaced alongside the advisory suggested_therapy text so the
        // doctor can pick a matching protocol to pre-fill the create-plan
        // form with - matching_protocols is just a menu, nothing here is
        // applied automatically. Generic protocols are always listed;
        // the caller's organization's active personalized protocols are
        // included when the org context is available.
        const cancers = diagnosedCancers(staging);
        const matchingProtocols = await this.repository.listRegimenProtocols({
            cancer_type_ids: cancers.map((cancer) => cancer.cancer_type_id),
            subtype_ids: cancers.flatMap((cancer) => (cancer.cancer_subtype_id ? [cancer.cancer_subtype_id] : [])),
            ...(organizationId ? { organization_id: organizationId } : {})
        });
        return {
            staging_detail_id: staging.staging_detail_id,
            patient_id: staging.patient_id,
            cancer_type: staging.cancer_types.cancer_type,
            cancer_subtype: staging.histopathology || staging.cancer_subtypes.subtype_name,
            additional_cancers: cancers.slice(1),
            clinical_stage: staging.clinical_stage,
            suggested_therapy: staging.derived_fields?.suggested_therapy ?? null,
            breast_mol_subtype: staging.derived_fields?.breast_mol_subtype ?? null,
            germline_referral_flag: staging.derived_fields?.germline_referral_flag ?? false,
            matching_protocols: matchingProtocols
        };
    }
    // ---------------------------------------------------------------
    // Regimen protocol templates (reference data - browsing does not
    // require a staging detail; previewPlan above is the shortcut for the
    // "already picked a diagnosis" path).
    // ---------------------------------------------------------------
    async listRegimenProtocols(filters) {
        return this.repository.listRegimenProtocols(filters);
    }
    async getProtocolPerformance(filters) {
        return this.repository.getProtocolPerformance(filters);
    }
    async getRegimenProtocol(protocolId, organizationId) {
        const protocol = await this.repository.findRegimenProtocolById(protocolId);
        if (!protocol) {
            throw new Error("Regimen protocol not found");
        }
        // Organization isolation: a personalized protocol may only be read
        // by a member of its owning organization (server-side - the org
        // always comes from the authenticated user context, never from
        // request input).
        if (protocol.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            if (!organizationId || protocol.organization_id !== organizationId) {
                throw new Error("You do not have access to this protocol");
            }
        }
        // Surface DILUTION DETAILS that are attached to the protocol but not to
        // any item (protocol_item_id IS NULL). They are not reachable through
        // the item-attached chemotherapy_protocol_dilutions relation, so we
        // expose them here as protocol_dilutions for the protocol builder.
        const protocolLevelDilutions = await this.repository.listProtocolLevelDilutions(protocolId);
        protocol.protocol_dilutions = protocolLevelDilutions;
        // POST-TREATMENT (ON DISCHARGE) medications come back through the
        // chemotherapy_discharge_instructions relation; expose them under the
        // protocol_discharge_instructions name the builder consumes.
        protocol.protocol_discharge_instructions = protocol.chemotherapy_discharge_instructions ?? [];
        const protocolCancers = protocol.chemotherapy_protocol_cancers ?? [];
        const cancerTypeIds = Array.from(new Set(protocolCancers.map((c) => c.cancer_type_id).filter(Boolean)));
        const subtypeIds = Array.from(new Set(protocolCancers.map((c) => c.subtype_id).filter(Boolean)));
        protocol.cancer_type_ids = cancerTypeIds.length > 0 ? cancerTypeIds : (protocol.cancer_type_id ? [protocol.cancer_type_id] : []);
        protocol.subtype_ids = subtypeIds.length > 0 ? subtypeIds : (protocol.subtype_id ? [protocol.subtype_id] : []);
        return protocol;
    }
    async getDischargeMedicinesForProtocol(protocolId, organizationId) {
        // Reuse the protocol read path so existence + personalized-protocol
        // org isolation are enforced before returning its discharge medicines.
        await this.getRegimenProtocol(protocolId, organizationId);
        return this.repository.listDischargeMedicinesForProtocol(protocolId);
    }
    async catalogMedicineGeneric(medicineIdOrName, customGenericName, meta, actingUserId) {
        const raw = (medicineIdOrName || "").trim();
        const cleanGenericName = (customGenericName || "").trim();
        if (!cleanGenericName && !raw) {
            throw new Error("Generic name or medicine name is required");
        }
        const finalGenericName = cleanGenericName || raw;
        // Check if an existing medicine matches by ID or Name
        let medicine = await this.repository.findMedicineById(raw);
        if (!medicine) {
            medicine = await this.repository.findMedicineByName(raw);
        }
        if (medicine) {
            // Existing medicine case
            let genericId = medicine.generic_id;
            if (genericId && genericId !== "GEN_NOT_SPECIFIED") {
                // 1. Update parent generic_master
                await this.repository.updateGenericMasterName(genericId, finalGenericName);
                // 2. Update ALL medicines in medicine_master sharing this generic_id
                await this.repository.updateAllMedicinesByGenericId(genericId, finalGenericName);
                // 3. Sync ALL child protocol tables connected via this generic_id
                await this.repository.syncGenericNameAcrossAllChildTablesByGenericId(genericId, finalGenericName);
            }
            else {
                // Assign new/matched generic_id
                const genRecord = await this.repository.findOrCreateGeneric(finalGenericName);
                genericId = genRecord ? genRecord.generic_id : "GEN_NOT_SPECIFIED";
                await this.repository.updateSingleMedicineGeneric(medicine.medicine_id, genericId, finalGenericName);
                // Sync child tables for this medicine_id
                await this.repository.syncMedicineGenericNameAcrossConnectedTables(medicine.medicine_id, finalGenericName);
                if (genericId && genericId !== "GEN_NOT_SPECIFIED") {
                    await this.repository.syncGenericNameAcrossAllChildTablesByGenericId(genericId, finalGenericName);
                }
            }
            return {
                medicine_id: medicine.medicine_id,
                generic_id: genericId,
                generic_name: finalGenericName,
                dosage_form: medicine.dosage_form
            };
        }
        // Brand New Typed Medicine case (not in DB yet)
        const genRecord = await this.repository.findOrCreateGeneric(finalGenericName);
        const createdMedicine = await this.repository.createMedicineFromProtocol({
            name: raw,
            genericName: finalGenericName,
            form: meta?.form,
            drugRole: meta?.drugRole
        });
        return {
            medicine_id: createdMedicine.medicine_id,
            generic_id: genRecord ? genRecord.generic_id : createdMedicine.generic_id,
            generic_name: finalGenericName,
            dosage_form: createdMedicine.dosage_form
        };
    }
    async listAllActiveMedicines() {
        return this.repository.listAllActiveMedicines();
    }
    async listDilutionMedicines() {
        return this.repository.listDilutionMedicines();
    }
    async listMedicinesByDrugRole(drugRole) {
        return this.repository.listMedicinesByDrugRole(drugRole);
    }
    async getProtocolFieldOptions() {
        return this.repository.getProtocolFieldOptions();
    }
    async getGenericFormsAndBrands() {
        return this.repository.getGenericFormsAndBrands();
    }
    async listTreatmentIntents() {
        return this.repository.listTreatmentIntents();
    }
    async getMedicinesByCancerTypesAndSubtypes(cancerTypeIds, subtypeIds, drugRole) {
        if (!cancerTypeIds || cancerTypeIds.length === 0) {
            return [];
        }
        return this.repository.getMedicinesByCancerTypesAndSubtypes(cancerTypeIds, subtypeIds, drugRole);
    }
    async getMedicinesByCancerTypeAndSubtype(cancerTypeId, subtypeId, drugRole) {
        return this.repository.getMedicinesByCancerTypesAndSubtypes([cancerTypeId], subtypeId ? [subtypeId] : undefined, drugRole);
    }
    // Upserts the dilutions that hang off a single protocol item. The
    // match priority mirrors applyStructure: explicit protocol_dilution_id
    // wins, then source_resource_id, then (medicine_id + form). Any existing
    // active dilution not kept in this pass is deactivated.
    async persistItemDilutions(tx, protocolId, itemId, dilutions, existingDilutions, actingUserId) {
        const keptDilutionIds = [];
        for (const dilution of dilutions ?? []) {
            const matchDilution = existingDilutions.find((ed) => dilution.protocol_dilution_id ? ed.protocol_dilution_id === dilution.protocol_dilution_id
                : dilution.source_resource_id ? ed.source_resource_id === dilution.source_resource_id
                    : (ed.medicine_id === dilution.medicine_id && ed.form === dilution.form));
            const item = await this.repository.findRegimenProtocolItemById(itemId);
            const dilutionPayload = {
                protocol_id: protocolId,
                protocol_item_id: itemId,
                medicine_id: dilution.medicine_id ?? null,
                generic_name: dilution.generic_name ?? null,
                drug_brand_name: dilution.drug_brand_name ?? null,
                form: dilution.form ?? null,
                dose: dilution.dose ?? null,
                dose_unit: dilution.dose_unit ?? null,
                dilution_volume: dilution.dilution_volume ?? null,
                dilution_volume_unit: dilution.dilution_volume_unit ?? null,
                diluent: dilution.diluent ?? null,
                comment: dilution.comment ?? null,
                active_status: dilution.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            };
            if (matchDilution) {
                keptDilutionIds.push(matchDilution.protocol_dilution_id);
                await this.repository.updateRegimenProtocolDilution(tx, matchDilution.protocol_dilution_id, dilutionPayload);
            }
            else {
                const newDilutionId = await this.repository.generateRegimenProtocolDilutionId(tx);
                keptDilutionIds.push(newDilutionId);
                await this.repository.createRegimenProtocolDilution(tx, {
                    protocol_dilution_id: newDilutionId,
                    source_resource_id: dilution.source_resource_id ?? null,
                    created_by: actingUserId,
                    ...dilutionPayload
                });
            }
        }
        for (const existingDilution of existingDilutions) {
            if (!keptDilutionIds.includes(existingDilution.protocol_dilution_id)) {
                await this.repository.deactivateRegimenProtocolDilution(tx, existingDilution.protocol_dilution_id);
            }
        }
    }
    // POST-TREATMENT (ON DISCHARGE) medications are persisted to the
    // chemotherapy_discharge_instructions table rather than to
    // chemotherapy_regimen_protocol_items. Rows are upserted by
    // discharge_instruction_id when editing; unmatched existing rows are
    // soft-deactivated (active_status = 0).
    async persistDischargeInstructions(tx, protocolId, instructions, existingInstructions, actingUserId) {
        const keptInstructionIds = [];
        let sequence = 1;
        for (const instruction of instructions ?? []) {
            const matchInstruction = instruction.discharge_instruction_id
                ? existingInstructions.find((ei) => ei.discharge_instruction_id === instruction.discharge_instruction_id)
                : undefined;
            const payload = {
                protocol_id: protocolId,
                medicine_id: instruction.medicine_id ?? null,
                generic_name: instruction.generic_name ?? null,
                drug_brand_name: instruction.drug_brand_name ?? null,
                drug_sequence: instruction.drug_sequence ?? sequence,
                drug_from: instruction.drug_from ?? null,
                frequency: instruction.frequency ?? null,
                duration: instruction.duration ?? null,
                duration_days: instruction.duration_days ?? null,
                patient_dose: instruction.patient_dose ?? null,
                patient_dose_unit: instruction.patient_dose_unit ?? null,
                administration_detail: instruction.administration_detail ?? null,
                comment: instruction.comment ?? null,
                active_status: instruction.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            };
            if (matchInstruction) {
                keptInstructionIds.push(matchInstruction.discharge_instruction_id);
                await this.repository.updateDischargeInstruction(tx, matchInstruction.discharge_instruction_id, payload);
            }
            else {
                const newId = await this.repository.generateDischargeInstructionId(tx);
                keptInstructionIds.push(newId);
                await this.repository.createDischargeInstruction(tx, {
                    discharge_instruction_id: newId,
                    source_resource_id: instruction.source_resource_id ?? null,
                    created_by: actingUserId,
                    ...payload
                });
            }
            sequence += 1;
        }
        for (const existing of existingInstructions) {
            if (!keptInstructionIds.includes(existing.discharge_instruction_id)) {
                await this.repository.deactivateDischargeInstruction(tx, existing.discharge_instruction_id);
            }
        }
    }
    // Protocol-level dilutions (hanging directly off the protocol with
    // protocol_item_id = null). Upserts by protocol_dilution_id if provided
    // or creates fresh rows. Unmatched active protocol-level rows are deactivated.
    async persistProtocolDilutions(tx, protocolId, dilutions, existingDilutions, actingUserId) {
        const keptDilutionIds = [];
        for (const dilution of dilutions ?? []) {
            if (!dilution.medicine_id?.trim() && !dilution.diluent?.trim()) {
                continue;
            }
            const matchDilution = dilution.protocol_dilution_id
                ? existingDilutions.find((ed) => ed.protocol_dilution_id === dilution.protocol_dilution_id)
                : undefined;
            const dilutionPayload = {
                protocol_id: protocolId,
                protocol_item_id: null,
                medicine_id: dilution.medicine_id?.trim() || null,
                generic_name: dilution.generic_name ?? null,
                drug_brand_name: dilution.drug_brand_name ?? null,
                form: dilution.form ?? null,
                dose: dilution.dose != null && String(dilution.dose).trim() !== "" ? Number(dilution.dose) : null,
                dose_unit: dilution.dose_unit ?? null,
                dilution_volume: dilution.dilution_volume != null && String(dilution.dilution_volume).trim() !== "" ? Number(dilution.dilution_volume) : null,
                dilution_volume_unit: dilution.dilution_volume_unit ?? null,
                diluent: dilution.diluent ?? null,
                comment: dilution.comment ?? null,
                active_status: dilution.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            };
            if (matchDilution) {
                keptDilutionIds.push(matchDilution.protocol_dilution_id);
                await this.repository.updateRegimenProtocolDilution(tx, matchDilution.protocol_dilution_id, dilutionPayload);
            }
            else {
                const newDilutionId = await this.repository.generateRegimenProtocolDilutionId(tx);
                keptDilutionIds.push(newDilutionId);
                await this.repository.createRegimenProtocolDilution(tx, {
                    protocol_dilution_id: newDilutionId,
                    source_resource_id: dilution.source_resource_id ?? null,
                    created_by: actingUserId,
                    ...dilutionPayload
                });
            }
        }
        for (const existingDilution of existingDilutions) {
            if (!keptDilutionIds.includes(existingDilution.protocol_dilution_id)) {
                await this.repository.deactivateRegimenProtocolDilution(tx, existingDilution.protocol_dilution_id);
            }
        }
    }
    async createRegimenProtocol(dto, actingUserId) {
        await this.resolveDtoMedicines(dto);
        const cancerTypeIds = dto.cancer_type_ids && dto.cancer_type_ids.length > 0
            ? dto.cancer_type_ids
            : (dto.cancer_type_id ? [dto.cancer_type_id] : []);
        const subtypeIds = dto.subtype_ids && dto.subtype_ids.length > 0
            ? dto.subtype_ids
            : (dto.subtype_id ? [dto.subtype_id] : []);
        const primaryCancerTypeId = cancerTypeIds[0] || dto.cancer_type_id;
        const primarySubtypeId = subtypeIds[0] || dto.subtype_id || null;
        const cancerType = await this.repository.findCancerTypeById(primaryCancerTypeId);
        if (!cancerType) {
            throw new Error("Cancer type not found");
        }
        // regimen_code is auto-generated to equal protocol_id (a freshly
        // generated globally-unique id), so no duplicate-code check is needed.
        if (!dto.items || dto.items.length === 0) {
            throw new Error("At least one protocol item (drug) is required");
        }
        for (const item of dto.items) {
            const medicine = await this.repository.findMedicineById(item.medicine_id);
            if (!medicine) {
                throw new Error(`Medicine not found: ${item.medicine_id}`);
            }
        }
        for (const instruction of dto.discharge_instructions ?? []) {
            if (!instruction.medicine_id) {
                continue;
            }
            const medicine = await this.repository.findMedicineById(instruction.medicine_id);
            if (!medicine) {
                throw new Error(`Discharge medicine not found: ${instruction.medicine_id}`);
            }
        }
        const protocolId = await prisma_1.default.$transaction(async (tx) => {
            const newProtocolId = await this.repository.generateRegimenProtocolId(tx);
            await this.repository.createRegimenProtocol(tx, {
                protocol_id: newProtocolId,
                regimen_code: newProtocolId,
                regimen_name: dto.regimen_name,
                protocol_version: dto.protocol_version ?? null,
                // Protocols created through the standard template API are
                // always globally shared reference templates. Personalized
                // organization-owned copies are created exclusively through
                // the personalize flow below.
                protocol_type: chemotherapy_constants_1.PROTOCOL_TYPE.GENERIC,
                organization_id: null,
                cancer_type_id: primaryCancerTypeId,
                subtype_id: primarySubtypeId,
                treatment_intent: dto.treatment_intent ?? null,
                standard_cycles: dto.standard_cycles ?? null,
                cycle_interval_days: dto.cycle_interval_days ?? null,
                guideline_source: dto.guideline_source ?? null,
                notes: dto.notes ?? null,
                no_of_days: dto.no_of_days ?? 1,
                created_by: actingUserId,
                updated_by: actingUserId,
                review_date: dto.review_date ? new Date(dto.review_date) : null
            });
            await this.repository.syncProtocolCancers(tx, newProtocolId, cancerTypeIds, subtypeIds);
            for (const item of dto.items) {
                // POST-TREATMENT (ON DISCHARGE) medications live in the
                // chemotherapy_discharge_instructions table, not as regimen
                // protocol items, so they are persisted separately below.
                if (item.drug_role === chemotherapy_constants_1.DRUG_ROLE.POSTMEDICATION) {
                    continue;
                }
                const itemId = await this.repository.generateRegimenProtocolItemId(tx);
                const genericName = await this.resolveItemGenericName(item.medicine_id);
                await this.repository.createRegimenProtocolItem(tx, {
                    protocol_item_id: itemId,
                    protocol_id: newProtocolId,
                    medicine_id: item.medicine_id,
                    generic_name: genericName,
                    drug_role: item.drug_role ?? "PRIMARY",
                    drug_sequence: item.drug_sequence,
                    drug_type: item.drug_type ?? null,
                    dosage: item.dosage ?? null,
                    dosage_unit: item.dosage_unit ?? null,
                    dose_calculation_method: item.dose_calculation_method ?? null,
                    dosing_basis: item.dosing_basis ?? null,
                    administration_route: item.administration_route ?? null,
                    infusion_type: item.infusion_type ?? null,
                    infusion_duration_minutes: item.infusion_duration_minutes ?? null,
                    administration_day: item.administration_day ?? null,
                    cycle_day: item.cycle_day ?? null,
                    frequency: item.frequency ?? null,
                    timing_relative_to_primary: item.timing_relative_to_primary ?? null,
                    patient_dose: item.patient_dose ?? null,
                    patient_dose_unit: item.patient_dose_unit ?? null,
                    administration_detail: item.administration_detail ?? null,
                    previous_toxicity: item.previous_toxicity ?? null,
                    remarks: item.remarks ?? null,
                    drug_brand_name: item.drug_brand_name ?? null
                });
                await this.persistItemDilutions(tx, newProtocolId, itemId, item.dilutions ?? [], [], actingUserId);
            }
            if (dto.discharge_instructions?.length) {
                await this.persistDischargeInstructions(tx, newProtocolId, dto.discharge_instructions, [], actingUserId);
            }
            if (dto.dilutions?.length) {
                await this.persistProtocolDilutions(tx, newProtocolId, dto.dilutions, [], actingUserId);
            }
            // Sync protocol days
            const existingDays = await this.repository.findRegimenProtocolDaysByProtocolId(newProtocolId);
            await this.syncProtocolDays(tx, newProtocolId, dto.days ?? [], existingDays.map((d) => ({ protocol_day_id: d.protocol_day_id, day_number: d.day_number })), actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: newProtocolId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ regimen_code: newProtocolId, cancer_type_id: dto.cancer_type_id, subtype_id: dto.subtype_id ?? null, item_count: dto.items.length })
            });
            return newProtocolId;
        }, { timeout: 20000 });
        return this.getRegimenProtocol(protocolId);
    }
    async updateRegimenProtocol(protocolId, dto, actingUserId) {
        await this.resolveDtoMedicines(dto);
        const existing = await this.repository.findRegimenProtocolById(protocolId);
        if (!existing) {
            throw new Error("Regimen protocol not found");
        }
        if (existing.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("Personalized protocols must be edited through the personalized protocol endpoints");
        }
        const hasCancerTypeChanges = dto.cancer_type_ids !== undefined || dto.cancer_type_id !== undefined;
        let cancerTypeIds = undefined;
        let subtypeIds = undefined;
        if (hasCancerTypeChanges) {
            cancerTypeIds = dto.cancer_type_ids && dto.cancer_type_ids.length > 0
                ? dto.cancer_type_ids
                : (dto.cancer_type_id ? [dto.cancer_type_id] : []);
            subtypeIds = dto.subtype_ids && dto.subtype_ids.length > 0
                ? dto.subtype_ids
                : (dto.subtype_id ? [dto.subtype_id] : []);
        }
        const protocolChanges = {
            ...(dto.regimen_name !== undefined ? { regimen_name: dto.regimen_name } : {}),
            ...(dto.protocol_version !== undefined ? { protocol_version: dto.protocol_version } : {}),
            ...(cancerTypeIds !== undefined && cancerTypeIds.length > 0 ? { cancer_type_id: cancerTypeIds[0] } : {}),
            ...(subtypeIds !== undefined ? { subtype_id: subtypeIds[0] || null } : (dto.subtype_id !== undefined ? { subtype_id: dto.subtype_id } : {})),
            ...(dto.treatment_intent !== undefined ? { treatment_intent: dto.treatment_intent } : {}),
            ...(dto.standard_cycles !== undefined ? { standard_cycles: dto.standard_cycles } : {}),
            ...(dto.cycle_interval_days !== undefined ? { cycle_interval_days: dto.cycle_interval_days } : {}),
            ...(dto.guideline_source !== undefined ? { guideline_source: dto.guideline_source } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
            ...(dto.no_of_days !== undefined ? { no_of_days: dto.no_of_days } : {}),
            ...(dto.active_status !== undefined ? { active_status: dto.active_status } : {}),
            updated_by: actingUserId,
            ...(dto.review_date !== undefined ? { review_date: dto.review_date ? new Date(dto.review_date) : null } : {})
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateRegimenProtocol(tx, protocolId, protocolChanges);
            if (hasCancerTypeChanges && cancerTypeIds) {
                await this.repository.syncProtocolCancers(tx, protocolId, cancerTypeIds, subtypeIds ?? []);
            }
            if (Object.keys(protocolChanges).length > 0) {
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_regimen_protocol",
                    entity_id: protocolId,
                    action: audit_types_1.AUDIT_ACTION.UPDATE,
                    performed_by: actingUserId,
                    change_summary: (0, audit_service_1.diffFields)(existing, protocolChanges)
                });
            }
            if (dto.discharge_instructions) {
                const existingDischarge = await this.repository.listDischargeMedicinesForProtocol(protocolId);
                await this.persistDischargeInstructions(tx, protocolId, dto.discharge_instructions, existingDischarge, actingUserId);
            }
            if (dto.dilutions) {
                const existingDilutions = await this.repository.listProtocolLevelDilutions(protocolId);
                await this.persistProtocolDilutions(tx, protocolId, dto.dilutions, existingDilutions, actingUserId);
            }
            // Sync protocol days
            const existingDays = await this.repository.findRegimenProtocolDaysByProtocolId(protocolId);
            await this.syncProtocolDays(tx, protocolId, dto.days ?? [], existingDays.map((d) => ({ protocol_day_id: d.protocol_day_id, day_number: d.day_number })), actingUserId);
        });
        return this.getRegimenProtocol(protocolId);
    }
    async addDischargeInstruction(protocolId, instruction, actingUserId) {
        await this.resolveDtoMedicines(instruction);
        const existing = await this.repository.findRegimenProtocolById(protocolId);
        if (!existing) {
            throw new Error("Regimen protocol not found");
        }
        if (instruction.medicine_id) {
            const medicine = await this.repository.findMedicineById(instruction.medicine_id);
            if (!medicine) {
                throw new Error("Medicine not found");
            }
        }
        const creation = await prisma_1.default.$transaction(async (tx) => {
            const newId = await this.repository.generateDischargeInstructionId(tx);
            await this.repository.createDischargeInstruction(tx, {
                discharge_instruction_id: newId,
                protocol_id: protocolId,
                source_resource_id: instruction.source_resource_id ?? null,
                medicine_id: instruction.medicine_id ?? null,
                generic_name: instruction.generic_name ?? null,
                drug_brand_name: instruction.drug_brand_name ?? null,
                drug_sequence: instruction.drug_sequence ?? null,
                drug_from: instruction.drug_from ?? null,
                frequency: instruction.frequency ?? null,
                duration: instruction.duration ?? null,
                duration_days: instruction.duration_days ?? null,
                patient_dose: instruction.patient_dose ?? null,
                patient_dose_unit: instruction.patient_dose_unit ?? null,
                administration_detail: instruction.administration_detail ?? null,
                comment: instruction.comment ?? null,
                active_status: instruction.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_discharge_instructions",
                entity_id: newId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: instruction.medicine_id ?? null, drug_sequence: instruction.drug_sequence ?? null })
            });
            return newId;
        });
        return this.getRegimenProtocol(protocolId);
    }
    async updateDischargeInstruction(protocolId, dischargeInstructionId, instruction, actingUserId) {
        await this.resolveDtoMedicines(instruction);
        const existingInstruction = await this.repository.findDischargeInstructionById(dischargeInstructionId);
        if (!existingInstruction) {
            throw new Error("Discharge instruction not found");
        }
        if (existingInstruction.protocol_id !== protocolId) {
            throw new Error("Discharge instruction does not belong to this protocol");
        }
        if (instruction.medicine_id) {
            const medicine = await this.repository.findMedicineById(instruction.medicine_id);
            if (!medicine) {
                throw new Error("Medicine not found");
            }
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateDischargeInstruction(tx, dischargeInstructionId, {
                medicine_id: instruction.medicine_id ?? null,
                generic_name: instruction.generic_name !== undefined ? instruction.generic_name : undefined,
                drug_brand_name: instruction.drug_brand_name ?? null,
                drug_sequence: instruction.drug_sequence ?? null,
                drug_from: instruction.drug_from ?? null,
                frequency: instruction.frequency ?? null,
                duration: instruction.duration ?? null,
                duration_days: instruction.duration_days ?? null,
                patient_dose: instruction.patient_dose ?? null,
                patient_dose_unit: instruction.patient_dose_unit ?? null,
                administration_detail: instruction.administration_detail ?? null,
                comment: instruction.comment ?? null,
                active_status: instruction.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_discharge_instructions",
                entity_id: dischargeInstructionId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: instruction.medicine_id ?? null, drug_sequence: instruction.drug_sequence ?? null })
            });
        });
        return this.getRegimenProtocol(protocolId);
    }
    async removeDischargeInstruction(protocolId, dischargeInstructionId, actingUserId) {
        const existingInstruction = await this.repository.findDischargeInstructionById(dischargeInstructionId);
        if (!existingInstruction) {
            throw new Error("Discharge instruction not found");
        }
        if (existingInstruction.protocol_id !== protocolId) {
            throw new Error("Discharge instruction does not belong to this protocol");
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateDischargeInstruction(tx, dischargeInstructionId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_discharge_instructions",
                entity_id: dischargeInstructionId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId })
            });
        });
        return this.getRegimenProtocol(protocolId);
    }
    async addRegimenProtocolItem(protocolId, item, actingUserId) {
        await this.resolveDtoMedicines(item);
        const existing = await this.repository.findRegimenProtocolById(protocolId);
        if (!existing) {
            throw new Error("Regimen protocol not found");
        }
        if (existing.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("Personalized protocols must be edited through the personalized protocol endpoints");
        }
        const medicine = await this.repository.findMedicineById(item.medicine_id);
        if (!medicine) {
            throw new Error("Medicine not found");
        }
        await prisma_1.default.$transaction(async (tx) => {
            const itemId = await this.repository.generateRegimenProtocolItemId(tx);
            await this.repository.createRegimenProtocolItem(tx, {
                protocol_item_id: itemId,
                protocol_id: protocolId,
                medicine_id: item.medicine_id,
                generic_name: medicine.generic_name,
                drug_role: item.drug_role ?? "PRIMARY",
                drug_sequence: item.drug_sequence,
                drug_type: item.drug_type ?? null,
                dosage: item.dosage ?? null,
                dosage_unit: item.dosage_unit ?? null,
                dose_calculation_method: item.dose_calculation_method ?? null,
                dosing_basis: item.dosing_basis ?? null,
                administration_route: item.administration_route ?? null,
                infusion_type: item.infusion_type ?? null,
                infusion_duration_minutes: item.infusion_duration_minutes ?? null,
                administration_day: item.administration_day ?? null,
                cycle_day: item.cycle_day ?? null,
                frequency: item.frequency ?? null,
                timing_relative_to_primary: item.timing_relative_to_primary ?? null,
                patient_dose: item.patient_dose ?? null,
                patient_dose_unit: item.patient_dose_unit ?? null,
                administration_detail: item.administration_detail ?? null,
                previous_toxicity: item.previous_toxicity ?? null,
                remarks: item.remarks ?? null,
                drug_brand_name: item.drug_brand_name ?? null
            });
            await this.persistItemDilutions(tx, protocolId, itemId, item.dilutions ?? [], [], actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: itemId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: item.medicine_id, drug_role: item.drug_role ?? "PRIMARY" })
            });
        });
        return this.getRegimenProtocol(protocolId);
    }
    async removeRegimenProtocolItem(protocolId, protocolItemId, actingUserId) {
        const existing = await this.repository.findRegimenProtocolById(protocolId);
        if (!existing) {
            throw new Error("Regimen protocol not found");
        }
        if (existing.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("Personalized protocols must be edited through the personalized protocol endpoints");
        }
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateRegimenProtocolItem(tx, protocolItemId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: protocolItemId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: item.medicine_id })
            });
        });
        return this.getRegimenProtocol(protocolId);
    }
    async updateRegimenProtocolItem(protocolId, protocolItemId, dto, actingUserId) {
        await this.resolveDtoMedicines(dto);
        const existing = await this.repository.findRegimenProtocolById(protocolId);
        if (!existing) {
            throw new Error("Regimen protocol not found");
        }
        if (existing.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("Personalized protocols must be edited through the personalized protocol endpoints");
        }
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        /* Re-resolve generic_name when the medicine changes; otherwise keep the
           value already stored on the item. */
        const targetMedicineId = dto.medicine_id ?? item.medicine_id;
        const genericName = dto.medicine_id && dto.medicine_id !== item.medicine_id
            ? await this.resolveItemGenericName(dto.medicine_id)
            : item.generic_name ?? null;
        await prisma_1.default.$transaction(async (tx) => {
            const updated = {
                medicine_id: targetMedicineId,
                generic_name: genericName,
                drug_role: dto.drug_role ?? item.drug_role,
                drug_sequence: dto.drug_sequence ?? item.drug_sequence,
                drug_type: dto.drug_type ?? item.drug_type,
                dosage: dto.dosage ?? item.dosage,
                dosage_unit: dto.dosage_unit ?? item.dosage_unit,
                dose_calculation_method: dto.dose_calculation_method ?? item.dose_calculation_method,
                dosing_basis: dto.dosing_basis ?? item.dosing_basis,
                administration_route: dto.administration_route ?? item.administration_route,
                infusion_type: dto.infusion_type ?? item.infusion_type,
                infusion_duration_minutes: dto.infusion_duration_minutes ?? item.infusion_duration_minutes,
                administration_day: dto.administration_day ?? item.administration_day,
                cycle_day: dto.cycle_day ?? item.cycle_day,
                frequency: dto.frequency ?? item.frequency,
                timing_relative_to_primary: dto.timing_relative_to_primary ?? item.timing_relative_to_primary,
                patient_dose: dto.patient_dose ?? item.patient_dose,
                patient_dose_unit: dto.patient_dose_unit ?? item.patient_dose_unit,
                administration_detail: dto.administration_detail ?? item.administration_detail,
                previous_toxicity: dto.previous_toxicity ?? item.previous_toxicity,
                remarks: dto.remarks ?? item.remarks,
                drug_brand_name: dto.drug_brand_name !== undefined ? dto.drug_brand_name : item.drug_brand_name,
            };
            await this.repository.updateRegimenProtocolItem(tx, protocolItemId, updated);
            const existingDilutions = (item.chemotherapy_protocol_dilutions ?? []).map((d) => ({
                protocol_dilution_id: d.protocol_dilution_id,
                source_resource_id: d.source_resource_id,
                medicine_id: d.medicine_id,
                form: d.form
            }));
            await this.persistItemDilutions(tx, protocolId, protocolItemId, dto.dilutions ?? [], existingDilutions, actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: protocolItemId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.diffFields)(item, updated)
            });
        });
        return this.getRegimenProtocol(protocolId);
    }
    // ---------------------------------------------------------------
    // Organization-specific personalized regimen protocols
    //
    // Lifecycle: GENERIC -> SELECT -> CLONE -> ORGANIZATION OWNERSHIP ->
    // CUSTOMIZE -> VALIDATE -> DRAFT -> ACTIVATE -> USE IN PLAN ->
    // NEW VERSION when clinically used.
    //
    // A personalized protocol is a full independent copy of a generic
    // protocol (protocol -> days -> items -> dilutions) created inside a
    // single transaction with brand-new IDs. The generic source is never
    // written to. Editing is only allowed while the copy has not been used
    // by a chemotherapy plan; once used, the only safe path is to create a
    // new version (protocol_reference -> previous version, original_protocol
    // -> root generic, protocol_version incremented).
    // ---------------------------------------------------------------
    assertPersonalizedOwner(protocol, organizationId) {
        if (!protocol) {
            throw new Error("Personalized protocol not found");
        }
        const p = protocol;
        if (p.protocol_type !== chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("This operation is only valid for personalized protocols");
        }
        if (!organizationId || p.organization_id !== organizationId) {
            throw new Error("You do not have access to this protocol");
        }
    }
    async assertNotClinicallyUsed(protocolId) {
        const usage = await this.repository.countPlansUsingProtocol(protocolId);
        if (usage > 0) {
            throw new Error("This protocol has already been referenced by a chemotherapy treatment plan; create a new version instead of modifying it");
        }
    }
    async validatePersonalizedStructure(dto, days, items) {
        if (dto.standard_cycles !== undefined && dto.standard_cycles !== null && dto.standard_cycles < 1) {
            throw new Error("standard_cycles must be at least 1");
        }
        if (dto.cycle_interval_days !== undefined && dto.cycle_interval_days !== null && dto.cycle_interval_days < 1) {
            throw new Error("cycle_interval_days must be at least 1");
        }
        const dayNumbers = days.map((d) => d.day_number);
        if (new Set(dayNumbers).size !== dayNumbers.length) {
            throw new Error("Duplicate day_number values are not allowed");
        }
        for (const day of days) {
            if (!Number.isInteger(day.day_number) || day.day_number < 1) {
                throw new Error("Each protocol day requires a day_number >= 1");
            }
            if (day.day_sequence !== undefined && day.day_sequence !== null && (!Number.isInteger(day.day_sequence) || day.day_sequence < 0)) {
                throw new Error("day_sequence must be >= 0");
            }
        }
        if (!items || items.length === 0) {
            throw new Error("At least one protocol item (drug) is required");
        }
        for (const item of items) {
            if (!item.medicine_id) {
                throw new Error("Each protocol item requires a medicine_id");
            }
            const medicine = await this.repository.findActiveMedicineById(item.medicine_id);
            if (!medicine) {
                throw new Error(`Medicine not found or inactive: ${item.medicine_id}`);
            }
            if (!Number.isInteger(item.drug_sequence) || item.drug_sequence < 1) {
                throw new Error("Each protocol item requires a drug_sequence >= 1");
            }
            if (item.drug_role && !Object.values(chemotherapy_constants_1.DRUG_ROLE).includes(item.drug_role)) {
                throw new Error(`drug_role must be one of: ${Object.values(chemotherapy_constants_1.DRUG_ROLE).join(", ")}`);
            }
            for (const dilution of item.dilutions ?? []) {
                if (dilution.medicine_id) {
                    const dilutionMedicine = await this.repository.findActiveMedicineById(dilution.medicine_id);
                    if (!dilutionMedicine) {
                        throw new Error(`Medicine not found or inactive for dilution: ${dilution.medicine_id}`);
                    }
                }
            }
        }
    }
    async resolveUniqueRegimenCode(tx, sourceRegimenCode, organizationId, newProtocolId) {
        // regimen_code is globally unique (uq_regimen_protocol_code), so the
        // personalized copy gets a derived code based on the source code,
        // the owning organization and its fresh protocol_id. Using the new
        // protocol_id guarantees uniqueness without any extra lookup.
        const base = `${sourceRegimenCode}-${organizationId}-${newProtocolId}`;
        let code = base;
        let suffix = 1;
        while (await tx.chemotherapy_regimen_protocol.findUnique({ where: { regimen_code: code } })) {
            suffix++;
            code = `${base}-${suffix}`;
        }
        return code;
    }
    incrementVersion(currentVersion) {
        const match = /(\d+)(?!.*\d)/.exec(currentVersion ?? "v0");
        const next = match ? Number(match[1]) + 1 : 1;
        return `v${next}`;
    }
    async syncProtocolDays(tx, protocolId, days, existingDays, actingUserId) {
        const keptDayIds = [];
        for (const day of days) {
            const match = existingDays.find((ed) => day.protocol_day_id ? ed.protocol_day_id === day.protocol_day_id
                : ed.day_number === day.day_number);
            const payload = {
                day_number: day.day_number,
                day_sequence: day.day_sequence ?? null,
                same_as_day_one: day.same_as_day_one ?? false,
                active_status: day.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            };
            if (match) {
                keptDayIds.push(match.protocol_day_id);
                await this.repository.updateRegimenProtocolDay(tx, match.protocol_day_id, payload);
            }
            else {
                const newDayId = await this.repository.generateRegimenProtocolDayId(tx);
                await this.repository.createRegimenProtocolDay(tx, {
                    protocol_day_id: newDayId,
                    protocol_id: protocolId,
                    day_number: day.day_number,
                    day_sequence: day.day_sequence ?? null,
                    same_as_day_one: day.same_as_day_one ?? false,
                    active_status: day.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                    created_by: actingUserId,
                    updated_by: actingUserId
                });
            }
        }
        for (const existingDay of existingDays) {
            if (!keptDayIds.includes(existingDay.protocol_day_id)) {
                await this.repository.deactivateRegimenProtocolDay(tx, existingDay.protocol_day_id);
            }
        }
    }
    async applyStructure(tx, protocolId, structure, existingDays, existingItems, actingUserId) {
        // ---------- Protocol days ----------
        const keptDayIds = [];
        for (const day of structure.days) {
            const match = existingDays.find((ed) => day.protocol_day_id ? ed.protocol_day_id === day.protocol_day_id
                : day.source_day_resource_id ? ed.source_day_resource_id === day.source_day_resource_id
                    : ed.day_number === day.day_number);
            const payload = {
                day_number: day.day_number,
                day_sequence: day.day_sequence ?? null,
                same_as_day_one: day.same_as_day_one ?? false,
                active_status: day.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                updated_by: actingUserId
            };
            if (match) {
                keptDayIds.push(match.protocol_day_id);
                await this.repository.updateRegimenProtocolDay(tx, match.protocol_day_id, payload);
            }
            else {
                const newDayId = await this.repository.generateRegimenProtocolDayId(tx);
                await this.repository.createRegimenProtocolDay(tx, {
                    protocol_day_id: newDayId,
                    protocol_id: protocolId,
                    source_day_resource_id: day.source_day_resource_id ?? null,
                    created_by: actingUserId,
                    ...payload
                });
            }
        }
        for (const existingDay of existingDays) {
            if (!keptDayIds.includes(existingDay.protocol_day_id)) {
                await this.repository.deactivateRegimenProtocolDay(tx, existingDay.protocol_day_id);
            }
        }
        // ---------- Protocol items (with dilutions) ----------
        const keptItemIds = [];
        for (const item of structure.items) {
            const match = existingItems.find((ei) => item.protocol_item_id ? ei.protocol_item_id === item.protocol_item_id
                : item.source_resource_id ? ei.source_resource_id === item.source_resource_id
                    : (ei.medicine_id === item.medicine_id && ei.drug_sequence === item.drug_sequence));
            const payload = {
                medicine_id: item.medicine_id,
                generic_name: item.generic_name ?? null,
                drug_role: item.drug_role ?? "PRIMARY",
                drug_sequence: item.drug_sequence,
                drug_type: item.drug_type ?? null,
                dosage: item.dosage ?? null,
                dosage_unit: item.dosage_unit ?? null,
                dose_calculation_method: item.dose_calculation_method ?? null,
                administration_route: item.administration_route ?? null,
                infusion_type: item.infusion_type ?? null,
                infusion_duration_minutes: item.infusion_duration_minutes ?? null,
                administration_day: item.administration_day ?? null,
                cycle_day: item.cycle_day ?? null,
                frequency: item.frequency ?? null,
                timing_relative_to_primary: item.timing_relative_to_primary ?? null,
                remarks: item.remarks ?? null,
                drug_brand_name: item.drug_brand_name ?? null,
                protocol_dose: item.protocol_dose ?? null,
                protocol_dose_unit: item.protocol_dose_unit ?? null,
                protocol_dose_text: item.protocol_dose_text ?? null,
                active_status: item.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE
            };
            let itemId;
            if (match) {
                keptItemIds.push(match.protocol_item_id);
                itemId = match.protocol_item_id;
                await this.repository.updateRegimenProtocolItem(tx, match.protocol_item_id, payload);
            }
            else {
                itemId = await this.repository.generateRegimenProtocolItemId(tx);
                keptItemIds.push(itemId);
                await this.repository.createRegimenProtocolItem(tx, {
                    protocol_item_id: itemId,
                    protocol_id: protocolId,
                    source_resource_id: item.source_resource_id ?? null,
                    ...payload
                });
            }
            const existingItemDilutions = existingItems.find((ei) => ei.protocol_item_id === itemId)?.chemotherapy_protocol_dilutions ?? [];
            const keptDilutionIds = [];
            for (const dilution of item.dilutions ?? []) {
                const matchDilution = existingItemDilutions.find((ed) => dilution.protocol_dilution_id ? ed.protocol_dilution_id === dilution.protocol_dilution_id
                    : dilution.source_resource_id ? ed.source_resource_id === dilution.source_resource_id
                        : (ed.medicine_id === dilution.medicine_id && ed.form === dilution.form));
                const dilutionPayload = {
                    protocol_id: protocolId,
                    protocol_item_id: itemId,
                    medicine_id: dilution.medicine_id ?? null,
                    drug_brand_name: dilution.drug_brand_name ?? null,
                    form: dilution.form ?? null,
                    dose: dilution.dose ?? null,
                    dose_unit: dilution.dose_unit ?? null,
                    dilution_volume: dilution.dilution_volume ?? null,
                    dilution_volume_unit: dilution.dilution_volume_unit ?? null,
                    diluent: dilution.diluent ?? null,
                    comment: dilution.comment ?? null,
                    active_status: dilution.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                    updated_by: actingUserId
                };
                if (matchDilution) {
                    keptDilutionIds.push(matchDilution.protocol_dilution_id);
                    await this.repository.updateRegimenProtocolDilution(tx, matchDilution.protocol_dilution_id, dilutionPayload);
                }
                else {
                    const newDilutionId = await this.repository.generateRegimenProtocolDilutionId(tx);
                    keptDilutionIds.push(newDilutionId);
                    await this.repository.createRegimenProtocolDilution(tx, {
                        protocol_dilution_id: newDilutionId,
                        source_resource_id: dilution.source_resource_id ?? null,
                        created_by: actingUserId,
                        ...dilutionPayload
                    });
                }
            }
            for (const existingDilution of existingItemDilutions) {
                if (!keptDilutionIds.includes(existingDilution.protocol_dilution_id)) {
                    await this.repository.deactivateRegimenProtocolDilution(tx, existingDilution.protocol_dilution_id);
                }
            }
        }
        for (const existingItem of existingItems) {
            if (!keptItemIds.includes(existingItem.protocol_item_id)) {
                await this.repository.deactivateRegimenProtocolItem(tx, existingItem.protocol_item_id);
            }
        }
    }
    async buildPersonalizedEditorPayload(protocol, organizationId) {
        const organization = await this.repository.findHospitalById(organizationId);
        const rootSource = protocol.original_protocol
            ? await this.repository.findRegimenProtocolById(protocol.original_protocol)
            : null;
        const parent = protocol.protocol_reference
            ? await this.repository.findRegimenProtocolByIdFull(protocol.protocol_reference)
            : null;
        const parentItemsById = new Map((parent?.chemotherapy_regimen_protocol_items ?? []).map((i) => [i.protocol_item_id, i]));
        const COMPARED_FIELDS = [
            "drug_role", "drug_sequence", "drug_type", "dosage", "dosage_unit",
            "dose_calculation_method", "administration_route", "infusion_type",
            "infusion_duration_minutes", "administration_day", "cycle_day", "frequency",
            "timing_relative_to_primary", "remarks", "drug_brand_name", "protocol_dose",
            "protocol_dose_unit", "protocol_dose_text"
        ];
        const items = (protocol.chemotherapy_regimen_protocol_items ?? []).map((item) => {
            const inherited = item.source_resource_id ? parentItemsById.get(item.source_resource_id) : null;
            const currentValues = {};
            for (const field of COMPARED_FIELDS) {
                const value = item[field];
                currentValues[field] = value != null && typeof value === "object" && "toJSON" in value ? Number(value) : value;
            }
            const diff = inherited ? (0, audit_service_1.diffFields)(inherited, currentValues) : "{}";
            return {
                ...item,
                inherited_from: item.source_resource_id ?? null,
                is_modified: diff !== "{}",
                original_values: inherited
                    ? COMPARED_FIELDS.reduce((acc, field) => {
                        const value = inherited[field];
                        acc[field] = value != null && typeof value === "object" && "toJSON" in value ? Number(value) : value;
                        return acc;
                    }, {})
                    : null,
                dilutions: (item.chemotherapy_protocol_dilutions ?? []).map((dilution) => ({
                    ...dilution,
                    inherited_from: dilution.source_resource_id ?? null
                }))
            };
        });
        const dayNumbers = new Set((protocol.chemotherapy_regimen_protocol_days ?? []).map((d) => d.day_number));
        const days = (protocol.chemotherapy_regimen_protocol_days ?? []).map((day) => ({
            ...day,
            items: items.filter((item) => item.administration_day === day.day_number).sort((a, b) => a.drug_sequence - b.drug_sequence)
        }));
        const unassignedItems = items.filter((item) => item.administration_day == null || !dayNumbers.has(item.administration_day));
        return {
            protocol: {
                protocol_id: protocol.protocol_id,
                regimen_code: protocol.regimen_code,
                regimen_name: protocol.regimen_name,
                protocol_version: protocol.protocol_version,
                protocol_type: protocol.protocol_type,
                organization_id: protocol.organization_id,
                protocol_reference: protocol.protocol_reference,
                original_protocol: protocol.original_protocol,
                cancer_type_id: protocol.cancer_type_id,
                subtype_id: protocol.subtype_id,
                treatment_intent: protocol.treatment_intent,
                standard_cycles: protocol.standard_cycles,
                cycle_interval_days: protocol.cycle_interval_days,
                guideline_source: protocol.guideline_source,
                notes: protocol.notes,
                composition: protocol.composition,
                additional_notes: protocol.additional_notes,
                no_of_days: protocol.no_of_days,
                day_care_referred: protocol.day_care_referred,
                create_day_care_appointment: protocol.create_day_care_appointment,
                active_status: protocol.active_status,
                created_at: protocol.created_at,
                updated_at: protocol.updated_at
            },
            organization: organization ? { hospital_id: organization.hospital_id, hospital_name: organization.hospital_name } : null,
            source_protocol: rootSource
                ? {
                    protocol_id: rootSource.protocol_id,
                    regimen_code: rootSource.regimen_code,
                    regimen_name: rootSource.regimen_name,
                    protocol_version: rootSource.protocol_version,
                    protocol_type: rootSource.protocol_type,
                    standard_cycles: rootSource.standard_cycles,
                    cycle_interval_days: rootSource.cycle_interval_days,
                    guideline_source: rootSource.guideline_source
                }
                : null,
            version: protocol.protocol_version ?? "v1",
            status: (protocol.active_status ?? 1) === chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE ? "ACTIVE" : "DRAFT",
            clinically_used: (await this.repository.countPlansUsingProtocol(protocol.protocol_id)) > 0,
            cancer_type: protocol.cancer_types ?? null,
            cancer_subtype: protocol.cancer_subtypes ?? null,
            days,
            unassigned_items: unassignedItems
        };
    }
    async listPersonalizedProtocols(organizationId) {
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const protocols = await this.repository.listPersonalizedProtocols(organizationId);
        return Promise.all(protocols.map((protocol) => this.buildPersonalizedEditorPayload(protocol, organizationId)));
    }
    async getPersonalizedProtocol(protocolId, organizationId) {
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        return this.buildPersonalizedEditorPayload(protocol, organizationId);
    }
    async personalizeProtocol(sourceProtocolId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const organization = await this.repository.findHospitalById(organizationId);
        if (!organization) {
            throw new Error("Organization (hospital) not found");
        }
        const source = await this.repository.findRegimenProtocolByIdFull(sourceProtocolId);
        if (!source) {
            throw new Error("Regimen protocol not found");
        }
        if (source.protocol_type === chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED) {
            throw new Error("Only generic protocols can be personalized");
        }
        if ((source.active_status ?? 1) !== chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE) {
            throw new Error("Only an active generic protocol can be personalized");
        }
        // Clone source structure unless the caller supplies an explicit
        // customization payload - the clone is the default starting point.
        const days = dto.days ?? (source.chemotherapy_regimen_protocol_days ?? []).map((day) => ({
            day_number: day.day_number,
            day_sequence: day.day_sequence,
            same_as_day_one: day.same_as_day_one,
            source_day_resource_id: day.source_day_resource_id ?? day.protocol_day_id
        }));
        const items = dto.items ?? (source.chemotherapy_regimen_protocol_items ?? []).map((item) => ({
            medicine_id: item.medicine_id,
            drug_role: item.drug_role,
            drug_sequence: item.drug_sequence,
            drug_type: item.drug_type,
            dosage: item.dosage != null ? Number(item.dosage) : null,
            dosage_unit: item.dosage_unit,
            dose_calculation_method: item.dose_calculation_method,
            dosing_basis: item.dosing_basis,
            administration_route: item.administration_route,
            infusion_type: item.infusion_type,
            infusion_duration_minutes: item.infusion_duration_minutes,
            administration_day: item.administration_day,
            cycle_day: item.cycle_day,
            frequency: item.frequency,
            timing_relative_to_primary: item.timing_relative_to_primary,
            remarks: item.remarks,
            drug_brand_name: item.drug_brand_name,
            protocol_dose: item.protocol_dose != null ? Number(item.protocol_dose) : null,
            protocol_dose_unit: item.protocol_dose_unit,
            protocol_dose_text: item.protocol_dose_text,
            source_resource_id: item.source_resource_id ?? item.protocol_item_id,
            dilutions: (item.chemotherapy_protocol_dilutions ?? []).map((dilution) => ({
                medicine_id: dilution.medicine_id,
                drug_brand_name: dilution.drug_brand_name,
                form: dilution.form,
                dose: dilution.dose != null ? Number(dilution.dose) : null,
                dose_unit: dilution.dose_unit,
                dilution_volume: dilution.dilution_volume != null ? Number(dilution.dilution_volume) : null,
                dilution_volume_unit: dilution.dilution_volume_unit,
                diluent: dilution.diluent,
                comment: dilution.comment,
                source_resource_id: dilution.source_resource_id ?? dilution.protocol_dilution_id
            }))
        }));
        await this.validatePersonalizedStructure(dto, days, items);
        const newProtocolId = await prisma_1.default.$transaction(async (tx) => {
            const protocolId = await this.repository.generateRegimenProtocolId(tx);
            const regimenCode = await this.resolveUniqueRegimenCode(tx, source.regimen_code, organizationId, protocolId);
            await this.repository.createRegimenProtocol(tx, {
                protocol_id: protocolId,
                regimen_code: regimenCode,
                regimen_name: dto.regimen_name ?? source.regimen_name,
                protocol_version: dto.protocol_version ?? "v1",
                protocol_type: chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED,
                organization_id: organizationId,
                protocol_reference: source.protocol_id,
                original_protocol: source.original_protocol ?? source.protocol_id,
                source_resource_id: source.protocol_id,
                cancer_type_id: source.cancer_type_id,
                subtype_id: source.subtype_id,
                treatment_intent: dto.treatment_intent ?? source.treatment_intent,
                standard_cycles: dto.standard_cycles ?? source.standard_cycles,
                cycle_interval_days: dto.cycle_interval_days ?? source.cycle_interval_days,
                guideline_source: dto.guideline_source ?? source.guideline_source,
                notes: dto.notes ?? source.notes,
                composition: dto.composition ?? source.composition,
                additional_notes: dto.additional_notes ?? source.additional_notes,
                no_of_days: dto.no_of_days ?? source.no_of_days,
                created_by: actingUserId,
                updated_by: actingUserId,
                day_care_referred: dto.day_care_referred ?? source.day_care_referred,
                create_day_care_appointment: dto.create_day_care_appointment ?? source.create_day_care_appointment,
                // A fresh personalized copy starts as an inactive draft - it
                // only becomes selectable for treatment after activation.
                active_status: chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.INACTIVE
            });
            await this.applyStructure(tx, protocolId, { days, items }, [], [], actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: protocolId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    source_protocol_id: source.protocol_id,
                    organization_id: organizationId,
                    regimen_code: regimenCode,
                    protocol_version: dto.protocol_version ?? "v1",
                    day_count: days.length,
                    item_count: items.length
                })
            });
            return protocolId;
        }, { timeout: 30000 });
        return this.getPersonalizedProtocol(newProtocolId, organizationId);
    }
    async updatePersonalizedProtocol(protocolId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const days = dto.days ?? (protocol.chemotherapy_regimen_protocol_days ?? []).map((day) => ({
            day_number: day.day_number,
            day_sequence: day.day_sequence,
            same_as_day_one: day.same_as_day_one,
            source_day_resource_id: day.source_day_resource_id ?? day.protocol_day_id
        }));
        const items = dto.items ?? (protocol.chemotherapy_regimen_protocol_items ?? []).map((item) => ({
            medicine_id: item.medicine_id,
            drug_role: item.drug_role,
            drug_sequence: item.drug_sequence,
            drug_type: item.drug_type,
            dosage: item.dosage != null ? Number(item.dosage) : null,
            dosage_unit: item.dosage_unit,
            dose_calculation_method: item.dose_calculation_method,
            dosing_basis: item.dosing_basis,
            administration_route: item.administration_route,
            infusion_type: item.infusion_type,
            infusion_duration_minutes: item.infusion_duration_minutes,
            administration_day: item.administration_day,
            cycle_day: item.cycle_day,
            frequency: item.frequency,
            timing_relative_to_primary: item.timing_relative_to_primary,
            remarks: item.remarks,
            drug_brand_name: item.drug_brand_name,
            protocol_dose: item.protocol_dose != null ? Number(item.protocol_dose) : null,
            protocol_dose_unit: item.protocol_dose_unit,
            protocol_dose_text: item.protocol_dose_text,
            source_resource_id: item.source_resource_id ?? item.protocol_item_id,
            dilutions: (item.chemotherapy_protocol_dilutions ?? []).map((dilution) => ({
                medicine_id: dilution.medicine_id,
                drug_brand_name: dilution.drug_brand_name,
                form: dilution.form,
                dose: dilution.dose != null ? Number(dilution.dose) : null,
                dose_unit: dilution.dose_unit,
                dilution_volume: dilution.dilution_volume != null ? Number(dilution.dilution_volume) : null,
                dilution_volume_unit: dilution.dilution_volume_unit,
                diluent: dilution.diluent,
                comment: dilution.comment,
                source_resource_id: dilution.source_resource_id ?? dilution.protocol_dilution_id
            }))
        }));
        await this.validatePersonalizedStructure(dto, days, items);
        const existingDays = protocol.chemotherapy_regimen_protocol_days;
        const existingItems = protocol.chemotherapy_regimen_protocol_items;
        await prisma_1.default.$transaction(async (tx) => {
            const protocolChanges = {
                ...(dto.regimen_name !== undefined ? { regimen_name: dto.regimen_name } : {}),
                ...(dto.treatment_intent !== undefined ? { treatment_intent: dto.treatment_intent } : {}),
                ...(dto.standard_cycles !== undefined ? { standard_cycles: dto.standard_cycles } : {}),
                ...(dto.cycle_interval_days !== undefined ? { cycle_interval_days: dto.cycle_interval_days } : {}),
                ...(dto.guideline_source !== undefined ? { guideline_source: dto.guideline_source } : {}),
                ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
                ...(dto.composition !== undefined ? { composition: dto.composition } : {}),
                ...(dto.additional_notes !== undefined ? { additional_notes: dto.additional_notes } : {}),
                ...(dto.no_of_days !== undefined ? { no_of_days: dto.no_of_days } : {}),
                ...(dto.day_care_referred !== undefined ? { day_care_referred: dto.day_care_referred } : {}),
                ...(dto.create_day_care_appointment !== undefined ? { create_day_care_appointment: dto.create_day_care_appointment } : {})
            };
            if (Object.keys(protocolChanges).length > 0) {
                await this.repository.updateRegimenProtocol(tx, protocolId, protocolChanges);
            }
            await this.applyStructure(tx, protocolId, { days, items }, existingDays, existingItems, actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: protocolId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    ...protocolChanges,
                    day_count: days.length,
                    item_count: items.length
                })
            });
        }, { timeout: 30000 });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async addPersonalizedProtocolItem(protocolId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        await this.validatePersonalizedStructure({}, [], [dto]);
        await prisma_1.default.$transaction(async (tx) => {
            const itemId = await this.repository.generateRegimenProtocolItemId(tx);
            await this.repository.createRegimenProtocolItem(tx, {
                protocol_item_id: itemId,
                protocol_id: protocolId,
                medicine_id: dto.medicine_id,
                drug_role: dto.drug_role ?? "PRIMARY",
                drug_sequence: dto.drug_sequence,
                drug_type: dto.drug_type ?? null,
                dosage: dto.dosage ?? null,
                dosage_unit: dto.dosage_unit ?? null,
                dose_calculation_method: dto.dose_calculation_method ?? null,
                administration_route: dto.administration_route ?? null,
                infusion_type: dto.infusion_type ?? null,
                infusion_duration_minutes: dto.infusion_duration_minutes ?? null,
                administration_day: dto.administration_day ?? null,
                cycle_day: dto.cycle_day ?? null,
                frequency: dto.frequency ?? null,
                timing_relative_to_primary: dto.timing_relative_to_primary ?? null,
                remarks: dto.remarks ?? null,
                drug_brand_name: dto.drug_brand_name ?? null,
                protocol_dose: dto.protocol_dose ?? null,
                protocol_dose_unit: dto.protocol_dose_unit ?? null,
                protocol_dose_text: dto.protocol_dose_text ?? null,
                source_resource_id: dto.source_resource_id ?? null,
                active_status: dto.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE
            });
            if (dto.dilutions && dto.dilutions.length > 0) {
                for (const dilution of dto.dilutions) {
                    const dilutionId = await this.repository.generateRegimenProtocolDilutionId(tx);
                    await this.repository.createRegimenProtocolDilution(tx, {
                        protocol_dilution_id: dilutionId,
                        protocol_id: protocolId,
                        protocol_item_id: itemId,
                        medicine_id: dilution.medicine_id ?? null,
                        form: dilution.form ?? null,
                        dose: dilution.dose ?? null,
                        dose_unit: dilution.dose_unit ?? null,
                        dilution_volume: dilution.dilution_volume ?? null,
                        dilution_volume_unit: dilution.dilution_volume_unit ?? null,
                        diluent: dilution.diluent ?? null,
                        comment: dilution.comment ?? null,
                        source_resource_id: dilution.source_resource_id ?? null,
                        active_status: dilution.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                        created_by: actingUserId
                    });
                }
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: itemId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: dto.medicine_id, drug_role: dto.drug_role ?? "PRIMARY" })
            });
        }, { timeout: 20000 });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async updatePersonalizedProtocolItem(protocolId, protocolItemId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        const itemChanges = {
            ...(dto.medicine_id !== undefined ? { medicine_id: dto.medicine_id } : {}),
            ...(dto.drug_role !== undefined ? { drug_role: dto.drug_role } : {}),
            ...(dto.drug_sequence !== undefined ? { drug_sequence: dto.drug_sequence } : {}),
            ...(dto.drug_type !== undefined ? { drug_type: dto.drug_type } : {}),
            ...(dto.dosage !== undefined ? { dosage: dto.dosage } : {}),
            ...(dto.dosage_unit !== undefined ? { dosage_unit: dto.dosage_unit } : {}),
            ...(dto.dose_calculation_method !== undefined ? { dose_calculation_method: dto.dose_calculation_method } : {}),
            ...(dto.administration_route !== undefined ? { administration_route: dto.administration_route } : {}),
            ...(dto.infusion_type !== undefined ? { infusion_type: dto.infusion_type } : {}),
            ...(dto.infusion_duration_minutes !== undefined ? { infusion_duration_minutes: dto.infusion_duration_minutes } : {}),
            ...(dto.administration_day !== undefined ? { administration_day: dto.administration_day } : {}),
            ...(dto.cycle_day !== undefined ? { cycle_day: dto.cycle_day } : {}),
            ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
            ...(dto.timing_relative_to_primary !== undefined ? { timing_relative_to_primary: dto.timing_relative_to_primary } : {}),
            ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {}),
            ...(dto.drug_brand_name !== undefined ? { drug_brand_name: dto.drug_brand_name } : {}),
            ...(dto.protocol_dose !== undefined ? { protocol_dose: dto.protocol_dose } : {}),
            ...(dto.protocol_dose_unit !== undefined ? { protocol_dose_unit: dto.protocol_dose_unit } : {}),
            ...(dto.protocol_dose_text !== undefined ? { protocol_dose_text: dto.protocol_dose_text } : {}),
            ...(dto.active_status !== undefined ? { active_status: dto.active_status } : {})
        };
        if (itemChanges.medicine_id !== undefined) {
            const medicine = await this.repository.findActiveMedicineById(itemChanges.medicine_id);
            if (!medicine) {
                throw new Error(`Medicine not found or inactive: ${itemChanges.medicine_id}`);
            }
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateRegimenProtocolItem(tx, protocolItemId, itemChanges);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: protocolItemId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.diffFields)(item, itemChanges)
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async removePersonalizedProtocolItem(protocolId, protocolItemId, organizationId, actingUserId) {
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        await prisma_1.default.$transaction(async (tx) => {
            // Deactivate the item together with any dilutions that hang off it
            // so nothing on the cloned hierarchy stays "active" under a
            // removed drug.
            const dilutions = await tx.chemotherapy_protocol_dilutions.findMany({
                where: { protocol_item_id: protocolItemId, active_status: 1 }
            });
            for (const dilution of dilutions) {
                await this.repository.deactivateRegimenProtocolDilution(tx, dilution.protocol_dilution_id);
            }
            await this.repository.deactivateRegimenProtocolItem(tx, protocolItemId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_items",
                entity_id: protocolItemId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, medicine_id: item.medicine_id, deactivated_dilutions: dilutions.length })
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async addPersonalizedProtocolDay(protocolId, organizationId, actingUserId, dto) {
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        await this.validatePersonalizedStructure({}, [dto], (protocol.chemotherapy_regimen_protocol_items ?? []).map((i) => ({
            medicine_id: i.medicine_id,
            drug_sequence: i.drug_sequence
        })));
        const existingDays = await this.repository.findRegimenProtocolDaysByProtocolId(protocolId);
        if (existingDays.some((d) => d.day_number === dto.day_number && (d.active_status ?? 1) === chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE)) {
            throw new Error(`Duplicate day_number: day ${dto.day_number} already exists on this protocol`);
        }
        await prisma_1.default.$transaction(async (tx) => {
            const dayId = await this.repository.generateRegimenProtocolDayId(tx);
            await this.repository.createRegimenProtocolDay(tx, {
                protocol_day_id: dayId,
                protocol_id: protocolId,
                day_number: dto.day_number,
                day_sequence: dto.day_sequence ?? null,
                same_as_day_one: dto.same_as_day_one ?? false,
                source_day_resource_id: dto.source_day_resource_id ?? null,
                active_status: dto.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                created_by: actingUserId,
                updated_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_days",
                entity_id: dayId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, day_number: dto.day_number })
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async updatePersonalizedProtocolDay(protocolId, protocolDayId, organizationId, actingUserId, dto) {
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const day = await this.repository.findRegimenProtocolDayById(protocolDayId);
        if (!day || day.protocol_id !== protocolId) {
            throw new Error("Protocol day not found on this protocol");
        }
        const dayChanges = {
            ...(dto.day_number !== undefined ? { day_number: dto.day_number } : {}),
            ...(dto.day_sequence !== undefined ? { day_sequence: dto.day_sequence } : {}),
            ...(dto.same_as_day_one !== undefined ? { same_as_day_one: dto.same_as_day_one } : {}),
            ...(dto.active_status !== undefined ? { active_status: dto.active_status } : {}),
            updated_by: actingUserId
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateRegimenProtocolDay(tx, protocolDayId, dayChanges);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_days",
                entity_id: protocolDayId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.diffFields)(day, dayChanges)
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async removePersonalizedProtocolDay(protocolId, protocolDayId, organizationId, actingUserId) {
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const day = await this.repository.findRegimenProtocolDayById(protocolDayId);
        if (!day || day.protocol_id !== protocolId) {
            throw new Error("Protocol day not found on this protocol");
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateRegimenProtocolDay(tx, protocolDayId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol_days",
                entity_id: protocolDayId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, day_number: day.day_number })
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async addPersonalizedProtocolDilution(protocolId, protocolItemId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        if (dto.medicine_id) {
            const medicine = await this.repository.findActiveMedicineById(dto.medicine_id);
            if (!medicine) {
                throw new Error(`Medicine not found or inactive: ${dto.medicine_id}`);
            }
        }
        await prisma_1.default.$transaction(async (tx) => {
            const dilutionId = await this.repository.generateRegimenProtocolDilutionId(tx);
            await this.repository.createRegimenProtocolDilution(tx, {
                protocol_dilution_id: dilutionId,
                protocol_id: protocolId,
                protocol_item_id: protocolItemId,
                medicine_id: dto.medicine_id ?? null,
                drug_brand_name: dto.drug_brand_name ?? null,
                form: dto.form ?? null,
                dose: dto.dose ?? null,
                dose_unit: dto.dose_unit ?? null,
                dilution_volume: dto.dilution_volume ?? null,
                dilution_volume_unit: dto.dilution_volume_unit ?? null,
                diluent: dto.diluent ?? null,
                comment: dto.comment ?? null,
                source_resource_id: dto.source_resource_id ?? null,
                active_status: dto.active_status ?? chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_protocol_dilutions",
                entity_id: dilutionId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, protocol_item_id: protocolItemId, medicine_id: dto.medicine_id ?? null })
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async updatePersonalizedProtocolDilution(protocolId, protocolItemId, protocolDilutionId, organizationId, actingUserId, dto) {
        await this.resolveDtoMedicines(dto);
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        const dilution = await this.repository.findRegimenProtocolDilutionById(protocolDilutionId);
        if (!dilution || dilution.protocol_id !== protocolId || dilution.protocol_item_id !== protocolItemId) {
            throw new Error("Protocol dilution not found on this item");
        }
        const dilutionChanges = {
            ...(dto.medicine_id !== undefined ? { medicine_id: dto.medicine_id } : {}),
            ...(dto.drug_brand_name !== undefined ? { drug_brand_name: dto.drug_brand_name } : {}),
            ...(dto.form !== undefined ? { form: dto.form } : {}),
            ...(dto.dose !== undefined ? { dose: dto.dose } : {}),
            ...(dto.dose_unit !== undefined ? { dose_unit: dto.dose_unit } : {}),
            ...(dto.dilution_volume !== undefined ? { dilution_volume: dto.dilution_volume } : {}),
            ...(dto.dilution_volume_unit !== undefined ? { dilution_volume_unit: dto.dilution_volume_unit } : {}),
            ...(dto.diluent !== undefined ? { diluent: dto.diluent } : {}),
            ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
            ...(dto.active_status !== undefined ? { active_status: dto.active_status } : {}),
            updated_by: actingUserId
        };
        if (dilutionChanges.medicine_id !== undefined && dilutionChanges.medicine_id !== null) {
            const medicine = await this.repository.findActiveMedicineById(dilutionChanges.medicine_id);
            if (!medicine) {
                throw new Error(`Medicine not found or inactive: ${dilutionChanges.medicine_id}`);
            }
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateRegimenProtocolDilution(tx, protocolDilutionId, dilutionChanges);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_protocol_dilutions",
                entity_id: protocolDilutionId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.diffFields)(dilution, dilutionChanges)
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async removePersonalizedProtocolDilution(protocolId, protocolItemId, protocolDilutionId, organizationId, actingUserId) {
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        await this.assertNotClinicallyUsed(protocolId);
        const item = await this.repository.findRegimenProtocolItemById(protocolItemId);
        if (!item || item.protocol_id !== protocolId) {
            throw new Error("Protocol item not found on this protocol");
        }
        const dilution = await this.repository.findRegimenProtocolDilutionById(protocolDilutionId);
        if (!dilution || dilution.protocol_id !== protocolId || dilution.protocol_item_id !== protocolItemId) {
            throw new Error("Protocol dilution not found on this item");
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateRegimenProtocolDilution(tx, protocolDilutionId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_protocol_dilutions",
                entity_id: protocolDilutionId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({ protocol_id: protocolId, protocol_item_id: protocolItemId, medicine_id: dilution.medicine_id })
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async activatePersonalizedProtocol(protocolId, organizationId, actingUserId) {
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const protocol = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(protocol, organizationId);
        const days = (protocol.chemotherapy_regimen_protocol_days ?? []).map((day) => ({
            day_number: day.day_number,
            day_sequence: day.day_sequence,
            same_as_day_one: day.same_as_day_one
        }));
        const items = (protocol.chemotherapy_regimen_protocol_items ?? []).map((item) => ({
            medicine_id: item.medicine_id,
            drug_role: item.drug_role,
            drug_sequence: item.drug_sequence,
            dosage: item.dosage != null ? Number(item.dosage) : null,
            dosage_unit: item.dosage_unit
        }));
        await this.validatePersonalizedStructure({}, days, items);
        if ((protocol.active_status ?? 1) === chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE) {
            return this.getPersonalizedProtocol(protocolId, organizationId);
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateRegimenProtocol(tx, protocolId, { active_status: chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: protocolId,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeStatusChange)("DRAFT", "ACTIVE", "Protocol validated and published")
            });
        });
        return this.getPersonalizedProtocol(protocolId, organizationId);
    }
    async createPersonalizedProtocolVersion(protocolId, organizationId, actingUserId, dto) {
        if (!organizationId) {
            throw new Error("Your account is not associated with a hospital/organization");
        }
        const current = await this.repository.findPersonalizedProtocolById(protocolId, organizationId);
        this.assertPersonalizedOwner(current, organizationId);
        const nextVersion = this.incrementVersion(current.protocol_version);
        const days = (current.chemotherapy_regimen_protocol_days ?? []).map((day) => ({
            day_number: day.day_number,
            day_sequence: day.day_sequence,
            same_as_day_one: day.same_as_day_one,
            source_day_resource_id: day.source_day_resource_id ?? day.protocol_day_id
        }));
        const items = (current.chemotherapy_regimen_protocol_items ?? []).map((item) => ({
            medicine_id: item.medicine_id,
            drug_role: item.drug_role,
            drug_sequence: item.drug_sequence,
            drug_type: item.drug_type,
            dosage: item.dosage != null ? Number(item.dosage) : null,
            dosage_unit: item.dosage_unit,
            dose_calculation_method: item.dose_calculation_method,
            dosing_basis: item.dosing_basis,
            administration_route: item.administration_route,
            infusion_type: item.infusion_type,
            infusion_duration_minutes: item.infusion_duration_minutes,
            administration_day: item.administration_day,
            cycle_day: item.cycle_day,
            frequency: item.frequency,
            timing_relative_to_primary: item.timing_relative_to_primary,
            remarks: item.remarks,
            drug_brand_name: item.drug_brand_name,
            protocol_dose: item.protocol_dose != null ? Number(item.protocol_dose) : null,
            protocol_dose_unit: item.protocol_dose_unit,
            protocol_dose_text: item.protocol_dose_text,
            source_resource_id: item.source_resource_id ?? item.protocol_item_id,
            dilutions: (item.chemotherapy_protocol_dilutions ?? []).map((dilution) => ({
                medicine_id: dilution.medicine_id,
                drug_brand_name: dilution.drug_brand_name,
                form: dilution.form,
                dose: dilution.dose != null ? Number(dilution.dose) : null,
                dose_unit: dilution.dose_unit,
                dilution_volume: dilution.dilution_volume != null ? Number(dilution.dilution_volume) : null,
                dilution_volume_unit: dilution.dilution_volume_unit,
                diluent: dilution.diluent,
                comment: dilution.comment,
                source_resource_id: dilution.source_resource_id ?? dilution.protocol_dilution_id
            }))
        }));
        await this.validatePersonalizedStructure({}, days, items);
        const newProtocolId = await prisma_1.default.$transaction(async (tx) => {
            const versionProtocolId = await this.repository.generateRegimenProtocolId(tx);
            const regimenCode = await this.resolveUniqueRegimenCode(tx, current.regimen_code, organizationId, versionProtocolId);
            await this.repository.createRegimenProtocol(tx, {
                protocol_id: versionProtocolId,
                regimen_code: regimenCode,
                regimen_name: current.regimen_name,
                protocol_version: nextVersion,
                protocol_type: chemotherapy_constants_1.PROTOCOL_TYPE.PERSONALIZED,
                organization_id: organizationId,
                protocol_reference: current.protocol_id,
                original_protocol: current.original_protocol ?? current.protocol_id,
                source_resource_id: current.protocol_id,
                cancer_type_id: current.cancer_type_id,
                subtype_id: current.subtype_id,
                treatment_intent: current.treatment_intent,
                standard_cycles: current.standard_cycles,
                cycle_interval_days: current.cycle_interval_days,
                guideline_source: current.guideline_source,
                notes: current.notes,
                composition: current.composition,
                additional_notes: current.additional_notes,
                no_of_days: current.no_of_days,
                day_care_referred: current.day_care_referred,
                create_day_care_appointment: current.create_day_care_appointment,
                active_status: chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.INACTIVE,
                created_by: actingUserId,
                updated_by: actingUserId
            });
            await this.applyStructure(tx, versionProtocolId, { days, items }, [], [], actingUserId);
            const supersedeNote = dto.reason
                ? `Superseded by ${versionProtocolId}: ${dto.reason}`
                : `Superseded by ${versionProtocolId}`;
            await this.repository.updateRegimenProtocol(tx, current.protocol_id, {
                active_status: chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.INACTIVE,
                created_by: actingUserId,
                updated_by: actingUserId,
                notes: appendNote(current.notes, supersedeNote)
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: versionProtocolId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    source_protocol_id: current.protocol_id,
                    organization_id: organizationId,
                    regimen_code: regimenCode,
                    protocol_version: nextVersion,
                    day_count: days.length,
                    item_count: items.length
                })
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_regimen_protocol",
                entity_id: current.protocol_id,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                change_summary: (0, audit_service_1.summarizeStatusChange)("ACTIVE", "DRAFT", supersedeNote)
            });
            return versionProtocolId;
        }, { timeout: 30000 });
        return this.getPersonalizedProtocol(newProtocolId, organizationId);
    }
    // A protocol is usable when it treats one of the diagnosed cancers
    // (findProtocolCancer) - the primary one or any additional cancer of a
    // multi-type diagnosis. Returns that cancer so the plan records it.
    assertProtocolUsable(protocol, cancers, organizationId) {
        let matched = null;
        if (cancers) {
            matched = findProtocolCancer(protocol, cancers);
            if (!matched) {
                const links = protocolLinks(protocol);
                const typeMatches = cancers.some((cancer) => links.some((link) => link.cancer_type_id === cancer.cancer_type_id));
                throw new Error(typeMatches
                    ? "Selected protocol does not match this patient's diagnosed cancer subtype"
                    : "Selected protocol does not match this patient's diagnosed cancer type");
            }
        }
        if (protocol.protocol_type === "PERSONALIZED") {
            // Personalized protocols are organization-scoped: only their
            // owning organization may use them, and only when published
            // (active). Generics stay globally selectable.
            if (protocol.active_status !== chemotherapy_constants_1.PROTOCOL_ACTIVE_STATUS.ACTIVE) {
                throw new Error("Selected personalized protocol is not active");
            }
            if (!organizationId || protocol.organization_id !== organizationId) {
                throw new Error("Selected personalized protocol does not belong to your organization");
            }
        }
        return matched;
    }
    async repository_findStagingDetailOrThrow(stagingDetailId) {
        const staging = await this.oncologyRepository.findStagingDetailById(stagingDetailId);
        if (!staging) {
            throw new Error("Staging detail not found");
        }
        return staging;
    }
    // ---------------------------------------------------------------
    // Plan CRUD
    // ---------------------------------------------------------------
    async createPlan(dto, actingUserId, organizationId) {
        if (dto.confirm_suggested_therapy !== true) {
            throw new Error("Explicit confirmation of the suggested therapy (or clinical rationale, if none was computed) is required before creating a chemotherapy plan");
        }
        const patient = await this.repository.findPatientById(dto.patient_id);
        if (!patient) {
            throw new Error("Patient not found");
        }
        // A plan is one course. Checked across every branch - the message
        // names the open plan and its branch so it can be closed there.
        const openPlan = await this.repository.findOpenPlanForPatient(dto.patient_id);
        if (openPlan) {
            throw new Error(openPlanMessage(openPlan));
        }
        const staging = await this.repository_findStagingDetailOrThrow(dto.staging_detail_id);
        if (staging.patient_id !== dto.patient_id) {
            throw new Error("The staging detail does not belong to this patient");
        }
        { /*const diagnosis = await this.repository.findDiagnosisById(dto.diagnosis_id);

        if (!diagnosis) {
            throw new Error("Diagnosis not found");
        }*/
        }
        const employee = await this.repository.findEmployeeById(dto.employee_id);
        if (!employee) {
            throw new Error("Doctor (employee) not found");
        }
        const department = await this.repository.findDepartmentById(dto.department_id);
        if (!department) {
            throw new Error("Department not found");
        }
        const branch = await this.repository.findBranchById(dto.branch_id);
        if (!branch) {
            throw new Error("Branch not found");
        }
        // If a protocol was picked, resolve its defaults - anything also
        // present in the request body (planned_cycles, cycle_interval_days,
        // plan_items, regimen_name/code) overrides the protocol's value.
        // This is a one-time copy: nothing here reads back from or writes to
        // chemotherapy_regimen_protocol after this point.
        let protocol = null;
        let protocolCancer = null;
        if (dto.protocol_id) {
            protocol = await this.repository.findRegimenProtocolById(dto.protocol_id);
            if (!protocol) {
                throw new Error("Regimen protocol not found");
            }
            protocolCancer = this.assertProtocolUsable(protocol, diagnosedCancers(staging), organizationId);
        }
        // The plan is for the diagnosed cancer its protocol treats - which may
        // be a secondary cancer of a multi-type diagnosis - else the primary.
        const planCancer = protocolCancer ?? diagnosedCancers(staging)[0];
        const resolvedRegimenName = dto.regimen_name ?? protocol?.regimen_name;
        const resolvedRegimenCode = dto.regimen_code ?? protocol?.regimen_code ?? null;
        const resolvedPlannedCycles = dto.planned_cycles ?? protocol?.standard_cycles ?? null;
        const resolvedCycleIntervalDays = dto.cycle_interval_days ?? protocol?.cycle_interval_days ?? null;
        const resolvedPlanItems = (dto.plan_items && dto.plan_items.length > 0)
            ? dto.plan_items
            : protocol ? protocolPlanItems(protocol) : [];
        if (!resolvedRegimenName) {
            throw new Error("regimen_name is required (or select a protocol_id to default it)");
        }
        if (!resolvedPlannedCycles || resolvedPlannedCycles < 1) {
            throw new Error("planned_cycles must be at least 1 (or select a protocol with a standard cycle count)");
        }
        if (resolvedPlanItems.length === 0) {
            throw new Error("At least one plan item (drug) is required (or select a protocol_id)");
        }
        await this.assertPlanItemDrugs(resolvedPlanItems);
        // Resolve patient_history_id: use what was passed (validated to
        // belong to this patient), else the patient's most recent record,
        // else auto-provision a minimal one - the column is NOT NULL but
        // almost no patient has one yet (no intake module writes it).
        let patientHistoryId = dto.patient_history_id ?? null;
        if (patientHistoryId) {
            const history = await this.repository.findPatientHistoryById(patientHistoryId);
            if (!history) {
                throw new Error("patient_history_id not found");
            }
            if (history.patient_id !== dto.patient_id) {
                throw new Error("The supplied patient_history_id does not belong to this patient");
            }
        }
        else {
            const existingHistory = await this.repository.findMostRecentPatientHistory(dto.patient_id);
            patientHistoryId = existingHistory?.patient_history_id ?? null;
        }
        const planId = await prisma_1.default.$transaction(async (tx) => {
            let finalPatientHistoryId;
            if (patientHistoryId) {
                finalPatientHistoryId = patientHistoryId;
            }
            else {
                finalPatientHistoryId = await (0, idGenerator_1.generateId)(tx, "PATIENT_HISTORY");
                await this.repository.createPatientHistory(tx, {
                    patient_history_id: finalPatientHistoryId,
                    patient_id: dto.patient_id,
                    visit_type: "Oncology",
                    visit_date: new Date(),
                    branch_id: dto.branch_id,
                    department_id: dto.department_id,
                    employee_id: dto.employee_id,
                    diagnosis_id: null,
                });
            }
            const newPlanId = await this.repository.generatePlanId(tx);
            await this.repository.createPlan(tx, {
                chemotherapy_plan_id: newPlanId,
                patient_history_id: finalPatientHistoryId,
                patient_id: dto.patient_id,
                encounter_no: dto.encounter_no ?? null,
                appointment_id: dto.appointment_id ?? null,
                diagnosis_id: null,
                employee_id: dto.employee_id,
                department_id: dto.department_id,
                branch_id: dto.branch_id,
                user_id: actingUserId,
                source_protocol_id: protocol?.protocol_id ?? null,
                regimen_name: resolvedRegimenName,
                regimen_code: resolvedRegimenCode,
                protocol_name: dto.protocol_name ?? protocol?.regimen_name ?? null,
                protocol_version: dto.protocol_version ?? protocol?.protocol_version ?? null,
                treatment_intent: dto.treatment_intent ?? protocol?.treatment_intent ?? null,
                cancer_stage: staging.clinical_stage ?? null,
                cancer_type: planCancer.cancer_type,
                cancer_subtype: planCancer.cancer_subtype,
                cancer_type_id: planCancer.cancer_type_id,
                subtype_id: planCancer.cancer_subtype_id,
                staging_detail_id: staging.staging_detail_id,
                ecog_status: dto.ecog_status ?? null,
                karnofsky_score: dto.karnofsky_score ?? null,
                planned_cycles: resolvedPlannedCycles,
                completed_cycles: 0,
                cycle_interval_days: resolvedCycleIntervalDays,
                treatment_start_date: new Date(dto.treatment_start_date),
                expected_end_date: dto.expected_end_date ? new Date(dto.expected_end_date) : null,
                treatment_status: chemotherapy_constants_1.PLAN_STATUS.PLANNED,
                consent_taken: dto.consent_taken ?? false,
                consent_date: dto.consent_date ? new Date(dto.consent_date) : null,
                insurance_type: dto.insurance_type ?? null,
                remarks: dto.remarks ?? null,
                discussion: dto.discussion ?? null,
                dosing_height_cm: dto.dosing_height_cm ?? null,
                dosing_weight_kg: dto.dosing_weight_kg ?? null,
                dosing_bsa: dto.dosing_bsa ?? null,
                dosing_serum_creatinine: dto.dosing_serum_creatinine ?? null,
                dosing_crcl: dto.dosing_crcl ?? null,
                created_by: actingUserId
            });
            // The plan's baseline items: its copy of the protocol. Each cycle
            // day's order is saved separately (savePlanOrder).
            const itemIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_ITEM, resolvedPlanItems.length);
            for (const [index, item] of resolvedPlanItems.entries()) {
                await this.repository.createPlanItem(tx, planItemCreateData(newPlanId, itemIds[index], item, actingUserId));
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan",
                entity_id: newPlanId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: dto.patient_id,
                branch_id: dto.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    regimen_name: resolvedRegimenName,
                    planned_cycles: resolvedPlannedCycles,
                    source_protocol_id: protocol?.protocol_id ?? null,
                    staging_detail_id: staging.staging_detail_id,
                    item_count: resolvedPlanItems.length
                })
            });
            return newPlanId;
        }, { timeout: 20000 });
        return this.getPlan(planId);
    }
    async getPlan(planId) {
        const plan = await this.repository.findPlanById(planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const [withOrders] = await this.withPlanOrders([plan], { withSchedule: true });
        return withOrders;
    }
    // ---------------------------------------------------------------
    // Plan consent (e-signatures captured on the Consultation Summary)
    // ---------------------------------------------------------------
    // Treatment cannot start without a signed consent form on this plan.
    // consent_taken is kept in sync by both the e-signature save and the
    // patient-document upload; the count covers rows saved before the flag
    // was introduced.
    async assertPlanConsent(planId, consentTaken, client = prisma_1.default) {
        if (consentTaken)
            return;
        const uploaded = await client.patient_document.count({
            where: { chemotherapy_plan_id: planId, document_type: "CONSENT_FORM" }
        });
        if (uploaded === 0) {
            throw new Error("A signed consent form is required before chemotherapy can start");
        }
    }
    normalizeConsentSignature(value) {
        const trimmed = String(value ?? "").trim();
        if (!trimmed)
            return null;
        if (!/^data:image\/(png|jpe?g);base64,/i.test(trimmed)) {
            throw new Error("Consent signatures must be PNG or JPEG images");
        }
        // Canvas PNGs are normally 20-80 KB; anything much larger is a wrong
        // upload and would bloat every plan/consent read.
        if (trimmed.length > 600_000) {
            throw new Error("A captured signature is too large. Clear it and capture again.");
        }
        return trimmed;
    }
    async getPlanConsent(planId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        return this.repository.findPlanConsent(planId);
    }
    async savePlanConsent(planId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot change consent on a plan that is already ${plan.treatment_status}`);
        }
        const patientSignature = this.normalizeConsentSignature(dto.patient_signature);
        const witnessSignature = this.normalizeConsentSignature(dto.witness_signature);
        const doctorSignature = this.normalizeConsentSignature(dto.doctor_signature);
        const status = patientSignature && witnessSignature && doctorSignature ? "SIGNED" : "DRAFT";
        let consentDate = null;
        if (dto.consent_date) {
            const parsed = new Date(dto.consent_date);
            if (Number.isNaN(parsed.getTime())) {
                throw new Error("consent_date must be a valid date");
            }
            consentDate = parsed;
        }
        else if (status === "SIGNED") {
            consentDate = new Date();
        }
        const trimmed = (value) => {
            const text = String(value ?? "").trim();
            return text || null;
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            const record = await this.repository.upsertPlanConsent(tx, planId, plan.patient_id, {
                consent_id: `CONSENT-${planId}`,
                patient_signature: patientSignature,
                witness_signature: witnessSignature,
                doctor_signature: doctorSignature,
                patient_name: trimmed(dto.patient_name),
                witness_name: trimmed(dto.witness_name),
                witness_relation: trimmed(dto.witness_relation),
                doctor_name: trimmed(dto.doctor_name),
                doctor_reg_no: trimmed(dto.doctor_reg_no),
                consent_date: consentDate,
                status,
                signed_at: status === "SIGNED" ? new Date() : null,
                signed_by: status === "SIGNED" ? actingUserId : null
            });
            // A signed uploaded form also makes the plan consented; clearing
            // every e-signature must not revoke that.
            const uploadedConsentCount = await tx.patient_document.count({
                where: { chemotherapy_plan_id: planId, document_type: "CONSENT_FORM" }
            });
            const consentTaken = status === "SIGNED" || uploadedConsentCount > 0;
            // Clearing e-signatures must not erase the date stamped by an
            // uploaded signed form.
            const effectiveConsentDate = consentDate ?? (uploadedConsentCount > 0 ? plan.consent_date : null);
            await this.repository.updatePlan(tx, planId, {
                consent_taken: consentTaken,
                consent_date: effectiveConsentDate,
                updated_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_consent",
                entity_id: record.consent_id,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: `Consent ${status}: patient=${patientSignature ? "captured" : "missing"}, witness=${witnessSignature ? "captured" : "missing"}, doctor=${doctorSignature ? "captured" : "missing"}`
            });
        });
        return this.repository.findPlanConsent(planId);
    }
    async listPlans(filters) {
        const result = await this.repository.listPlans(filters);
        return { ...result, rows: await this.withPlanOrders(result.rows) };
    }
    // The planned date of every cycle day (chemotherapy.schedule.ts). A
    // failure here must not block reading the plan.
    async planSchedule(plan) {
        try {
            return await (0, chemotherapy_schedule_1.computePlanSchedule)(prisma_1.default, plan);
        }
        catch (error) {
            console.error("Failed to calculate the plan's cycle day dates:", error?.message ?? error);
            return [];
        }
    }
    /*
     * Adds each plan's saved cycle day orders (headers, in cycle / day
     * order) and its current_order - the first ORDERED day, else the
     * latest IN_ADMINISTRATION one, else the latest COMPLETED one (see
     * pickCurrentOrder) - with that day's items and hydration. Readers
     * (prescription, pharmacy slip, patient details) show current_order's
     * rows, falling back to the baseline chemotherapy_plan_items.
     */
    async withPlanOrders(plans, options = {}) {
        if (plans.length === 0) {
            return [];
        }
        const headers = await this.repository.listPlanOrders(plans.map((plan) => plan.chemotherapy_plan_id));
        const ordersByPlan = new Map();
        for (const header of headers) {
            const list = ordersByPlan.get(header.chemotherapy_plan_id) ?? [];
            list.push(header);
            ordersByPlan.set(header.chemotherapy_plan_id, list);
        }
        const currentIdFor = (plan) => pickCurrentOrder(ordersByPlan.get(plan.chemotherapy_plan_id) ?? [], !chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status))?.plan_order_id;
        const currentIds = plans
            .map(currentIdFor)
            .filter((id) => Boolean(id));
        const currentOrders = currentIds.length > 0 ? await this.repository.findPlanOrdersWithRows(currentIds) : [];
        // Single-plan reads get every cycle day's planned date; lists keep
        // only the dates stored on the orders (no protocol lookup per plan).
        const schedules = options.withSchedule
            ? await Promise.all(plans.map((plan) => this.planSchedule(plan)))
            : plans.map(() => []);
        return plans.map((plan, index) => {
            const schedule = schedules[index];
            const withDate = (order) => ({
                ...order,
                planned_date: order.planned_date ?? plannedDateOf(schedule, order.cycle_number, order.cycle_day)
            });
            const orders = (ordersByPlan.get(plan.chemotherapy_plan_id) ?? []).map(withDate);
            const currentId = currentIdFor(plan);
            const current = currentOrders.find((order) => order.plan_order_id === currentId);
            return {
                ...plan,
                plan_orders: orders,
                current_order: current ? withDate(current) : null,
                // The planned date of every cycle day (chemotherapy.schedule.ts).
                chemotherapy_plan_schedule: schedule
            };
        });
    }
    /*
     * Latest saved plan for a patient, scoped like the encounters
     * /latest feed - deliberately NOT behind branchScope so the
     * patient-details page can show plan data regardless of which
     * branch recorded it or which branch the UI has selected.
     * Isolation mirrors getLatestEncountersForPatient: top-level
     * admins see every branch, everyone else is limited to their
     * ACTIVE user_branch_mapping branches, and zero mappings yields
     * null instead of a 403.
     */
    async getLatestPlanForPatient(patientId, userId, role) {
        const isTopLevelAdmin = roles_1.TOP_LEVEL_ADMIN_ROLES.some((r) => r.toLowerCase() === String(role ?? "").toLowerCase());
        let branchIds = null;
        if (!isTopLevelAdmin) {
            const mappings = await this.repository.findActiveBranchMappingsForUser(userId);
            branchIds = mappings.map((m) => String(m.branch_id));
            if (branchIds.length === 0) {
                const [emp, usr] = await Promise.all([
                    prisma_1.default.employees.findUnique({
                        where: { user_id: userId },
                        select: { branch_id: true },
                    }),
                    prisma_1.default.user_table.findUnique({
                        where: { user_id: userId },
                        select: { branch_id: true },
                    }),
                ]);
                const fallbackBranchId = emp?.branch_id || usr?.branch_id;
                if (fallbackBranchId) {
                    branchIds = [String(fallbackBranchId)];
                }
            }
            if (branchIds.length === 0) {
                return null;
            }
        }
        const plan = await this.repository.findLatestPlanForPatient(patientId, branchIds);
        if (!plan) {
            return null;
        }
        const [withOrders] = await this.withPlanOrders([plan], { withSchedule: true });
        return withOrders;
    }
    /**
     * GET /chemotherapy/pharmacy-slips?encounter_no= - the visit's pharmacy
     * slips (not CANCELLED) with their items, for the consultation Summary
     * print. Branch-scoped like latest-for-patient: top-level admins see
     * every branch, others their ACTIVE mappings (none -> empty list).
     * One slip per cycle day order: the newest wins if several are open.
     */
    async getPharmacySlipsForEncounter(encounterNo, userId, role) {
        const isTopLevelAdmin = roles_1.TOP_LEVEL_ADMIN_ROLES.some((r) => r.toLowerCase() === String(role ?? "").toLowerCase());
        let branchIds = null;
        if (!isTopLevelAdmin) {
            const mappings = await this.repository.findActiveBranchMappingsForUser(userId);
            branchIds = mappings.map((m) => String(m.branch_id));
            if (branchIds.length === 0) {
                return [];
            }
        }
        const slips = await this.repository.findPharmacySlipsByEncounter(encounterNo, branchIds);
        // Newest first within a cycle day, so the first slip seen per order wins.
        const seenOrders = new Set();
        return slips
            .filter((slip) => {
            const key = slip.plan_order_id ?? `${slip.cycle_number ?? ""}/${slip.cycle_day ?? ""}`;
            if (seenOrders.has(key))
                return false;
            seenOrders.add(key);
            return true;
        })
            .map((slip) => ({
            ...slip,
            pharmacy_slip_item: slip.pharmacy_slip_item.map((item) => ({
                ...item,
                quantity: item.quantity != null ? Number(item.quantity) : null
            }))
        }));
    }
    async updatePlan(planId, dto, actingUserId, organizationId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot update a plan that is already ${plan.treatment_status}`);
        }
        // Diagnosis re-link: must be this patient's staging detail.
        let staging = null;
        if (dto.staging_detail_id) {
            staging = await this.repository_findStagingDetailOrThrow(dto.staging_detail_id);
            if (staging.patient_id !== plan.patient_id) {
                throw new Error("The staging detail does not belong to this plan's patient");
            }
        }
        const protocolChanging = Boolean(dto.source_protocol_id) && dto.source_protocol_id !== plan.source_protocol_id;
        // The diagnosis the plan follows: the one being linked, else the
        // current one when a protocol switch has to be checked against it.
        const diagnosis = staging ?? (protocolChanging && plan.staging_detail_id
            ? await this.repository_findStagingDetailOrThrow(plan.staging_detail_id)
            : null);
        const cancers = diagnosis ? diagnosedCancers(diagnosis) : null;
        // Protocol switch. Copies the new protocol's defaults exactly like
        // createPlan's one-time copy; explicit fields in the body still win.
        // Only while PLANNED - plan items can't be replaced after that, so
        // the header would no longer match the drugs.
        let protocolChanges = {};
        let protocolCancer = null;
        let newProtocol = null;
        if (protocolChanging) {
            if (plan.treatment_status !== chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
                throw new Error("The protocol can only be changed while the plan is still PLANNED");
            }
            const protocol = await this.repository.findRegimenProtocolById(dto.source_protocol_id);
            newProtocol = protocol;
            if (!protocol) {
                throw new Error("Regimen protocol not found");
            }
            protocolCancer = this.assertProtocolUsable(protocol, cancers, organizationId);
            protocolChanges = {
                source_protocol_id: protocol.protocol_id,
                regimen_name: protocol.regimen_name,
                regimen_code: protocol.regimen_code ?? null,
                protocol_name: protocol.regimen_name,
                protocol_version: protocol.protocol_version ?? null,
                treatment_intent: protocol.treatment_intent ?? null,
                ...(protocol.standard_cycles ? { planned_cycles: protocol.standard_cycles } : {}),
                ...(protocol.cycle_interval_days ? { cycle_interval_days: protocol.cycle_interval_days } : {})
            };
        }
        else if (cancers && plan.source_protocol_id) {
            // Diagnosis refresh under the current protocol: stay on the
            // diagnosed cancer it treats. If it no longer treats any, that is
            // not an error here - the doctor picks a new protocol next.
            const currentProtocol = await this.repository.findRegimenProtocolById(plan.source_protocol_id);
            protocolCancer = currentProtocol ? findProtocolCancer(currentProtocol, cancers) : null;
        }
        // The plan's cancer context is the diagnosed cancer its protocol
        // treats (a secondary cancer of a multi-type diagnosis included),
        // else the primary one. It is refreshed even when the staging id is
        // unchanged - the Diagnosis step edits the same staging detail in
        // place. The stage follows the linked staging detail.
        let cancerChanges = {};
        if (cancers) {
            const planCancer = protocolCancer ?? cancers[0];
            cancerChanges = {
                cancer_type_id: planCancer.cancer_type_id,
                subtype_id: planCancer.cancer_subtype_id,
                cancer_type: planCancer.cancer_type,
                cancer_subtype: planCancer.cancer_subtype,
                ...(staging
                    ? { staging_detail_id: staging.staging_detail_id, cancer_stage: staging.clinical_stage ?? null }
                    : {})
            };
        }
        const planChanges = {
            ...protocolChanges,
            ...cancerChanges,
            ...(dto.regimen_name !== undefined ? { regimen_name: dto.regimen_name } : {}),
            ...(dto.regimen_code !== undefined ? { regimen_code: dto.regimen_code } : {}),
            ...(dto.protocol_name !== undefined ? { protocol_name: dto.protocol_name } : {}),
            ...(dto.protocol_version !== undefined ? { protocol_version: dto.protocol_version } : {}),
            ...(dto.treatment_goal !== undefined ? { treatment_goal: dto.treatment_goal } : {}),
            ...(dto.treatment_intent !== undefined ? { treatment_intent: dto.treatment_intent } : {}),
            ...(dto.ecog_status !== undefined ? { ecog_status: dto.ecog_status } : {}),
            ...(dto.karnofsky_score !== undefined ? { karnofsky_score: dto.karnofsky_score } : {}),
            ...(dto.planned_cycles !== undefined ? { planned_cycles: dto.planned_cycles } : {}),
            ...(dto.cycle_interval_days !== undefined ? { cycle_interval_days: dto.cycle_interval_days } : {}),
            ...(dto.expected_end_date !== undefined ? { expected_end_date: dto.expected_end_date ? new Date(dto.expected_end_date) : null } : {}),
            ...(dto.consent_taken !== undefined ? { consent_taken: dto.consent_taken } : {}),
            ...(dto.consent_date !== undefined ? { consent_date: dto.consent_date ? new Date(dto.consent_date) : null } : {}),
            ...(dto.insurance_type !== undefined ? { insurance_type: dto.insurance_type } : {}),
            ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {}),
            ...(dto.discussion !== undefined ? { discussion: dto.discussion } : {}),
            ...(dto.dosing_height_cm !== undefined ? { dosing_height_cm: dto.dosing_height_cm } : {}),
            ...(dto.dosing_weight_kg !== undefined ? { dosing_weight_kg: dto.dosing_weight_kg } : {}),
            ...(dto.dosing_bsa !== undefined ? { dosing_bsa: dto.dosing_bsa } : {}),
            ...(dto.dosing_serum_creatinine !== undefined ? { dosing_serum_creatinine: dto.dosing_serum_creatinine } : {}),
            ...(dto.dosing_crcl !== undefined ? { dosing_crcl: dto.dosing_crcl } : {})
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updatePlan(tx, planId, planChanges);
            if (protocolChanging && newProtocol) {
                // The saved cycle day orders and hydration were for the old
                // protocol (a PLANNED plan has none completed), and the
                // baseline becomes a copy of the new protocol.
                await this.repository.deleteOpenPlanOrders(tx, planId);
                await this.repository.deletePlanHydration(tx, planId);
                await this.repository.deactivateActivePlanItems(tx, planId);
                const baselineItems = protocolPlanItems(newProtocol);
                const itemIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_ITEM, baselineItems.length);
                for (const [index, item] of baselineItems.entries()) {
                    await this.repository.createPlanItem(tx, planItemCreateData(planId, itemIds[index], item, actingUserId));
                }
            }
            if (Object.keys(planChanges).length > 0) {
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_plan",
                    entity_id: planId,
                    action: audit_types_1.AUDIT_ACTION.UPDATE,
                    performed_by: actingUserId,
                    patient_id: plan.patient_id,
                    branch_id: plan.branch_id,
                    change_summary: (0, audit_service_1.diffFields)(plan, planChanges)
                });
            }
        });
        return this.getPlan(planId);
    }
    async changePlanStatus(planId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (!isPlanStatus(dto.status)) {
            throw new Error(`status must be one of: ${Object.values(chemotherapy_constants_1.PLAN_STATUS).join(", ")}`);
        }
        const current = plan.treatment_status;
        const allowed = chemotherapy_constants_1.PLAN_STATUS_TRANSITIONS[current] ?? [];
        if (!allowed.includes(dto.status)) {
            throw new Error(`Cannot transition plan from ${current} to ${dto.status}`);
        }
        if ((dto.status === chemotherapy_constants_1.PLAN_STATUS.CANCELLED || dto.status === chemotherapy_constants_1.PLAN_STATUS.DISCONTINUED) && !dto.reason?.trim()) {
            throw new Error(`A reason is required to mark a plan as ${dto.status}`);
        }
        if (current === chemotherapy_constants_1.PLAN_STATUS.PLANNED && dto.status === chemotherapy_constants_1.PLAN_STATUS.ACTIVE) {
            await this.assertPlanConsent(planId, !!plan.consent_taken);
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            // A closed course leaves no cycle day half administered.
            if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(dto.status)) {
                await this.closeOpenAdministrationDays(tx, planId, undefined, `Plan ${dto.status.toLowerCase()}${dto.reason?.trim() ? `: ${dto.reason.trim()}` : ""}`, actingUserId);
            }
            await this.repository.updatePlan(tx, planId, {
                treatment_status: dto.status,
                remarks: appendNote(plan.remarks, dto.reason ? `[${dto.status}] ${dto.reason}` : null)
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan",
                entity_id: planId,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeStatusChange)(current, dto.status, dto.reason)
            });
        });
        return this.getPlan(planId);
    }
    // ---------------------------------------------------------------
    // Plan items
    // ---------------------------------------------------------------
    async addPlanItem(planId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot add a drug to a plan that is already ${plan.treatment_status}`);
        }
        await this.assertPlanItemDrugs([dto]);
        await prisma_1.default.$transaction(async (tx) => {
            const itemId = await this.repository.generatePlanItemId(tx);
            await this.repository.createPlanItem(tx, planItemCreateData(planId, itemId, dto, actingUserId));
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: itemId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    chemotherapy_plan_id: planId,
                    medicine_id: dto.medicine_id ?? null,
                    drug_name: dto.medicine_id ? null : dto.drug_name ?? null,
                    drug_role: dto.drug_role ?? "PRIMARY"
                })
            });
        });
        return this.getPlan(planId);
    }
    async updatePlanItem(planId, planItemId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const item = await this.repository.findPlanItemById(planItemId);
        if (!item || item.chemotherapy_plan_id !== planId || item.active_status !== 1) {
            throw new Error("Plan item not found on this plan");
        }
        await this.assertPlanItemEditable(plan, item, "edited");
        if (dto.medicine_id && dto.medicine_id !== item.medicine_id) {
            const medicine = await this.repository.findMedicineById(dto.medicine_id);
            if (!medicine) {
                throw new Error("Medicine not found");
            }
        }
        // The drug: a medicine from the list, or (medicine_id: null) the
        // name the doctor typed for this patient.
        let drugChanges = {};
        if (dto.medicine_id) {
            drugChanges = { medicine_id: dto.medicine_id, drug_name: null };
        }
        else if (dto.medicine_id === null || (dto.drug_name !== undefined && !item.medicine_id)) {
            if (!dto.drug_name?.trim()) {
                throw new Error("Select a drug from the list or type a drug name");
            }
            drugChanges = { medicine_id: null, drug_name: dto.drug_name.trim() };
        }
        const itemChanges = {
            ...drugChanges,
            ...(dto.formulation !== undefined ? { formulation: dto.formulation } : {}),
            ...(dto.infusion_type !== undefined ? { infusion_type: dto.infusion_type } : {}),
            ...(dto.infusion_rate !== undefined ? { infusion_rate: dto.infusion_rate } : {}),
            ...(dto.administration_day !== undefined ? { administration_day: dto.administration_day } : {}),
            ...(dto.cycle_day !== undefined ? { cycle_day: dto.cycle_day } : {}),
            ...(dto.timing_relative_to_primary !== undefined ? { timing_relative_to_primary: dto.timing_relative_to_primary } : {}),
            ...(dto.administration_detail !== undefined ? { administration_detail: dto.administration_detail } : {}),
            ...(dto.drug_role !== undefined ? { drug_role: dto.drug_role } : {}),
            ...(dto.drug_sequence !== undefined ? { drug_sequence: dto.drug_sequence } : {}),
            ...(dto.drug_type !== undefined ? { drug_type: dto.drug_type } : {}),
            ...(dto.dosage !== undefined ? { protocol_dose: dto.dosage } : {}),
            ...(dto.dosage_unit !== undefined ? { protocol_dose_unit: dto.dosage_unit } : {}),
            ...(dto.dose_calculation_method !== undefined ? { dose_calculation_method: dto.dose_calculation_method } : {}),
            ...(dto.calculated_dose !== undefined ? { calculated_dose: dto.calculated_dose } : {}),
            ...(dto.calculated_dose_unit !== undefined ? { calculated_dose_unit: dto.calculated_dose_unit } : {}),
            ...(dto.administration_route !== undefined ? { administration_route: dto.administration_route } : {}),
            ...(dto.infusion_duration_minutes !== undefined ? { infusion_duration_minutes: dto.infusion_duration_minutes } : {}),
            ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
            ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {}),
            ...(dto.duration !== undefined ? { duration: dto.duration } : {})
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updatePlanItem(tx, planItemId, itemChanges);
            if (item.plan_order_id) {
                await this.repository.touchPlanOrder(tx, item.plan_order_id);
            }
            if (Object.keys(itemChanges).length > 0) {
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_plan_items",
                    entity_id: planItemId,
                    action: audit_types_1.AUDIT_ACTION.UPDATE,
                    performed_by: actingUserId,
                    patient_id: plan.patient_id,
                    branch_id: plan.branch_id,
                    change_summary: (0, audit_service_1.diffFields)(item, itemChanges)
                });
            }
        });
        return this.getPlan(planId);
    }
    async removePlanItem(planId, planItemId, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const item = await this.repository.findPlanItemById(planItemId);
        if (!item || item.chemotherapy_plan_id !== planId || item.active_status !== 1) {
            throw new Error("Plan item not found on this plan");
        }
        await this.assertPlanItemEditable(plan, item, "removed");
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivatePlanItem(tx, planItemId);
            if (item.plan_order_id) {
                await this.repository.touchPlanOrder(tx, item.plan_order_id);
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: planItemId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ medicine_id: item.medicine_id, drug_name: item.drug_name })
            });
        });
        return this.getPlan(planId);
    }
    // Replaces the plan's baseline items (its copy of the protocol) in one
    // transaction; cycle day orders are untouched (see savePlanOrder). Old
    // items are deactivated, not deleted, so administration records keep
    // their link.
    async replacePlanItems(planId, items, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (plan.treatment_status !== chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
            throw new Error("Plan items can only be changed while the plan is still PLANNED");
        }
        await this.assertPlanItemDrugs(items);
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateActivePlanItems(tx, planId);
            const itemIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_ITEM, items.length);
            for (const [index, item] of items.entries()) {
                await this.repository.createPlanItem(tx, planItemCreateData(planId, itemIds[index], item, actingUserId));
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: planId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ replaced_with_item_count: items.length })
            });
        }, { timeout: 20000 });
        return this.getPlan(planId);
    }
    // ---------------------------------------------------------------
    // Plan hydration (Chemotherapy Order > Hydration)
    // ---------------------------------------------------------------
    async listPlanHydration(planId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        return this.repository.findPlanHydration(planId);
    }
    // Replaces the plan's baseline hydration rows as a whole. A cycle day's
    // hydration is saved with its order (savePlanOrder).
    async replacePlanHydration(planId, rows, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot change the hydration of a plan that is already ${plan.treatment_status}`);
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deletePlanHydration(tx, planId);
            const ids = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_HYDRATION, rows.length);
            for (const [index, row] of rows.entries()) {
                await this.repository.createPlanHydration(tx, planHydrationCreateData(planId, ids[index], index, row, actingUserId));
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_hydration",
                entity_id: planId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ row_count: rows.length })
            });
        });
        return this.repository.findPlanHydration(planId);
    }
    // ---------------------------------------------------------------
    // Discharge (take-home) medicines. These rows belong to THIS patient's
    // plan only: a drug picked from medicine_master is stored by medicine_id,
    // a name the doctor types is stored as drug_name on the plan item and
    // is never written to medicine_master, and neither the regimen protocol's
    // discharge instructions nor its master data are touched.
    // ---------------------------------------------------------------
    async listPlanDischargeMedicines(planId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        return this.repository.findPlanDischargeItems(planId);
    }
    async addPlanDischargeMedicine(planId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot add a discharge medicine to a plan that is already ${plan.treatment_status}`);
        }
        await this.assertPlanItemDrugs([dto]);
        const item = { ...dto, drug_role: chemotherapy_constants_1.DRUG_ROLE.DISCHARGE };
        await prisma_1.default.$transaction(async (tx) => {
            const itemId = await this.repository.generatePlanItemId(tx);
            await this.repository.createPlanItem(tx, planItemCreateData(planId, itemId, item, actingUserId));
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: itemId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    discharge_medicine: true,
                    medicine_id: dto.medicine_id ?? null,
                    drug_name: dto.medicine_id ? null : dto.drug_name ?? null
                })
            });
        });
        return this.repository.findPlanDischargeItems(planId);
    }
    async updatePlanDischargeMedicine(planId, planItemId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const item = await this.repository.findPlanItemById(planItemId);
        if (!item || item.chemotherapy_plan_id !== planId || item.active_status !== 1) {
            throw new Error("Plan item not found on this plan");
        }
        if (item.drug_role !== chemotherapy_constants_1.DRUG_ROLE.DISCHARGE) {
            throw new Error("That row is not a discharge medicine");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot change a discharge medicine on a plan that is already ${plan.treatment_status}`);
        }
        const changes = await this.planDischargeItemChanges(item, dto);
        if (Object.keys(changes).length === 0) {
            return this.repository.findPlanDischargeItems(planId);
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updatePlanItem(tx, planItemId, changes);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: planItemId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.diffFields)(item, changes)
            });
        });
        return this.repository.findPlanDischargeItems(planId);
    }
    async removePlanDischargeMedicine(planId, planItemId, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const item = await this.repository.findPlanItemById(planItemId);
        if (!item || item.chemotherapy_plan_id !== planId || item.active_status !== 1) {
            throw new Error("Plan item not found on this plan");
        }
        if (item.drug_role !== chemotherapy_constants_1.DRUG_ROLE.DISCHARGE) {
            throw new Error("That row is not a discharge medicine");
        }
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivatePlanItem(tx, planItemId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_items",
                entity_id: planItemId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ discharge_medicine: true, medicine_id: item.medicine_id, drug_name: item.drug_name })
            });
        });
        return this.repository.findPlanDischargeItems(planId);
    }
    /* A discharge row edit: the drug (a medicine from the list, or - with
       medicine_id null - a name typed for this patient) and its columns.
       drug_role is fixed by the endpoint and never taken from the body. */
    async planDischargeItemChanges(item, dto) {
        let drugChanges = {};
        if (dto.medicine_id) {
            drugChanges = { medicine_id: dto.medicine_id, drug_name: null };
        }
        else if (dto.medicine_id === null || (dto.drug_name !== undefined && !item.medicine_id)) {
            if (!dto.drug_name?.trim()) {
                throw new Error("Select a drug from the list or type a drug name");
            }
            drugChanges = { medicine_id: null, drug_name: dto.drug_name.trim() };
        }
        const changes = {
            ...drugChanges,
            ...(dto.drug_sequence !== undefined ? { drug_sequence: dto.drug_sequence } : {}),
            ...(dto.drug_type !== undefined ? { drug_type: dto.drug_type } : {}),
            ...(dto.formulation !== undefined ? { formulation: dto.formulation } : {}),
            ...(dto.dosage !== undefined ? { protocol_dose: dto.dosage } : {}),
            ...(dto.dosage_unit !== undefined ? { protocol_dose_unit: dto.dosage_unit } : {}),
            ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
            ...(dto.administration_detail !== undefined ? { administration_detail: dto.administration_detail } : {}),
            ...(dto.duration !== undefined ? { duration: dto.duration } : {}),
            ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {})
        };
        if (dto.medicine_id && dto.medicine_id !== item.medicine_id) {
            const medicine = await this.repository.findMedicineById(dto.medicine_id);
            if (!medicine) {
                throw new Error("Medicine not found");
            }
        }
        return changes;
    }
    // ---------------------------------------------------------------
    // Cycle day orders (Chemotherapy Order tab). One saved order per plan
    // + cycle + medication day, holding that day's Chemotherapy Orders,
    // Premedication, Supportive (plan items) and Hydration rows. It is
    // ORDERED until the consultation is submitted, then COMPLETED and
    // read-only; completing a cycle's last medication day completes the
    // cycle, and the last cycle completes the plan (the course).
    // ---------------------------------------------------------------
    async listPlanOrders(planId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        return this.repository.listPlanOrders([planId]);
    }
    async getPlanOrder(planId, cycleNumber, cycleDay) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const header = await this.repository.findPlanOrder(prisma_1.default, planId, cycleNumber, cycleDay);
        const order = header ? await this.repository.findPlanOrderWithRows(header.plan_order_id) : null;
        if (!order) {
            return null;
        }
        return {
            ...order,
            planned_date: order.planned_date ?? plannedDateOf(await this.planSchedule(plan), cycleNumber, cycleDay)
        };
    }
    // Suggests baseline lab / non-lab / tissue investigations for the medicines
    // on a cycle-day order. Mappings were imported for curated drug ids, while
    // existing protocols use legacy medicine ids, so an exact id match, the
    // medicine name, and the generic name are all considered (longest name wins
    // - e.g. Trastuzumab deruxtecan over Trastuzumab).
    async getMedicineInvestigations(medicineIds) {
        const ids = [...new Set(medicineIds.map((id) => id.trim()).filter(Boolean))];
        if (ids.length === 0) {
            return { lab: [], nonLab: [] };
        }
        const [medicines, labMappings, nonLabMappings] = await Promise.all([
            this.repository.findActiveMedicinesByIds(ids),
            this.repository.listDrugLabMonitoringMappings(),
            this.repository.listDrugNonLabMappings()
        ]);
        const mappingMedicines = new Map();
        for (const row of [...labMappings, ...nonLabMappings]) {
            mappingMedicines.set(row.medicine_master.medicine_id, row.medicine_master);
        }
        const matchedByMedicine = new Map();
        for (const medicine of medicines) {
            let best = null;
            let bestScore = 0;
            for (const mappingMedicine of mappingMedicines.values()) {
                const score = scoreMedicineMatch(medicine, mappingMedicine);
                if (score > bestScore) {
                    best = mappingMedicine;
                    bestScore = score;
                }
            }
            if (best) {
                matchedByMedicine.set(medicine.medicine_id, best);
            }
        }
        const matchedMappingIds = new Set([...matchedByMedicine.values()].map((medicine) => medicine.medicine_id));
        if (matchedMappingIds.size === 0) {
            return { lab: [], nonLab: [] };
        }
        const lab = new Map();
        for (const row of labMappings) {
            if (!matchedMappingIds.has(row.medicine_id)) {
                continue;
            }
            const key = `${row.lab_test_id}:${row.monitoring_phase ?? "BASELINE"}`;
            const current = lab.get(key) ?? {
                lab_test_id: row.lab_test_id,
                investigation_name: row.lab_test_master.test_name,
                investigation_category: chemotherapy_constants_1.PLAN_INVESTIGATION_CATEGORY.LAB,
                investigation_type: row.lab_test_master.sample_type ?? row.lab_test_master.lab_test_category?.category_name ?? null,
                test_code: row.lab_test_master.test_code ?? null,
                sample_type: row.lab_test_master.sample_type ?? null,
                category_name: row.lab_test_master.lab_test_category?.category_name ?? null,
                source_test_text: row.source_test_text ?? null,
                monitoring_phase: row.monitoring_phase ?? "BASELINE",
                priority: "Normal",
                item_status: chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.PLANNED,
                source_medicine_ids: new Set(),
                source_drug_names: new Set()
            };
            current.source_medicine_ids.add(row.medicine_id);
            for (const [targetId, mappingMedicine] of matchedByMedicine.entries()) {
                if (mappingMedicine.medicine_id === row.medicine_id) {
                    const target = medicines.find((medicine) => medicine.medicine_id === targetId);
                    if (target)
                        current.source_drug_names.add(target.medicine_name);
                }
            }
            if (row.source_test_text)
                current.source_test_text = row.source_test_text;
            lab.set(key, current);
        }
        const nonLab = new Map();
        for (const row of nonLabMappings) {
            if (!matchedMappingIds.has(row.medicine_id)) {
                continue;
            }
            const type = (row.investigation_type ?? "").toLowerCase();
            const category = type.includes("tissue") || type.includes("molecular")
                ? chemotherapy_constants_1.PLAN_INVESTIGATION_CATEGORY.TISSUE
                : chemotherapy_constants_1.PLAN_INVESTIGATION_CATEGORY.NON_LAB;
            const key = `${category}:${normalizedMedicineText(row.investigation_name)}`;
            const current = nonLab.get(key) ?? {
                investigation_name: row.investigation_name,
                investigation_category: category,
                investigation_type: row.investigation_type ?? null,
                source_test_text: null,
                monitoring_phase: "BASELINE",
                priority: "Normal",
                item_status: chemotherapy_constants_1.PLAN_INVESTIGATION_STATUS.PLANNED,
                source_medicine_ids: new Set(),
                source_drug_names: new Set()
            };
            current.source_medicine_ids.add(row.medicine_id);
            for (const [targetId, mappingMedicine] of matchedByMedicine.entries()) {
                if (mappingMedicine.medicine_id === row.medicine_id) {
                    const target = medicines.find((medicine) => medicine.medicine_id === targetId);
                    if (target)
                        current.source_drug_names.add(target.medicine_name);
                }
            }
            nonLab.set(key, current);
        }
        const serialize = (row) => ({
            ...row,
            source_medicine_ids: [...row.source_medicine_ids].join(","),
            source_drug_names: [...row.source_drug_names].join(", "),
            lab_test_id: row.lab_test_id ?? null
        });
        return {
            lab: [...lab.values()]
                .map(serialize)
                .sort((a, b) => a.investigation_name.localeCompare(b.investigation_name)),
            nonLab: [...nonLab.values()]
                .map(serialize)
                .sort((a, b) => a.investigation_name.localeCompare(b.investigation_name))
        };
    }
    // ---------------------------------------------------------------
    // Import drug->monitoring mappings from an uploaded Excel file.
    // Populates drug_lab_monitoring and drug_non_lab_investigation so the
    // medicine-investigations endpoint can auto-suggest baseline lab tests
    // and non-lab/tissue investigations for ordered medicines.
    // ---------------------------------------------------------------
    async importDrugMonitoringMappings(fileBuffer, fileName) {
        const workbook = XLSX.read(fileBuffer, { type: "buffer" });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const raw = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
        if (!raw || raw.length === 0) {
            throw new Error("Excel sheet is empty.");
        }
        const headers = raw[0].map((h) => String(h ?? "").trim());
        const normalize = (value) => (value ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
        const scoreTestMatch = (target, mappingName) => {
            const targetName = normalize(target.test_name);
            const mapping = normalize(mappingName);
            if (!mapping)
                return 0;
            if (targetName === mapping)
                return 10000;
            if (mapping.length >= 4 && targetName.includes(mapping))
                return 2000 + mapping.length;
            if (targetName.length >= 4 && mapping.includes(targetName))
                return 1500 + targetName.length;
            const tTokens = new Set(targetName.split(" ").filter(Boolean));
            const mTokens = new Set(mapping.split(" ").filter(Boolean));
            let overlap = 0;
            for (const t of tTokens)
                if (mTokens.has(t))
                    overlap += 1;
            return overlap > 0 ? overlap * 100 : 0;
        };
        const findBestLabTest = (testName, labTestByName, labTests) => {
            const key = normalize(testName);
            if (key && labTestByName.has(key)) {
                return labTestByName.get(key);
            }
            let best = null;
            let bestScore = 0;
            for (const test of labTests) {
                const score = scoreTestMatch(test, testName);
                if (score > bestScore) {
                    best = test;
                    bestScore = score;
                }
            }
            return bestScore >= 200 ? best : null;
        };
        const findColumn = (candidates) => {
            const normalized = headers.map((h) => normalize(h));
            for (const candidate of candidates) {
                const cn = normalize(candidate);
                const exactIndex = normalized.findIndex((h) => h === cn);
                if (exactIndex !== -1)
                    return headers[exactIndex];
                const containsIndex = normalized.findIndex((h) => h.includes(cn) || cn.includes(h));
                if (containsIndex !== -1)
                    return headers[containsIndex];
            }
            return undefined;
        };
        const colMedicine = findColumn([
            "medicine_name",
            "medicine name",
            "drug name",
            "drug_name",
        ]);
        const colGeneric = findColumn(["generic_name", "generic name"]);
        const colLabTest = findColumn([
            "lab_test_name",
            "lab test name",
            "blood test",
            "lab test",
        ]);
        const colPhase = findColumn([
            "monitoring_phase",
            "monitoring phase",
            "phase",
        ]);
        const colInvestigation = findColumn([
            "investigation_name",
            "investigation name",
            "non-lab investigation",
            "other investigation",
            "non lab investigation",
        ]);
        const colInvestigationType = findColumn([
            "investigation_type",
            "investigation type",
            "type",
        ]);
        const colSourceText = findColumn([
            "source_test_text",
            "source test text",
            "notes",
            "remarks",
        ]);
        if (!colMedicine) {
            throw new Error("No medicine name column found in Excel. Expected one of: medicine_name, medicine name, drug name, drug_name.");
        }
        const medicineIdx = headers.indexOf(colMedicine);
        const genericIdx = colGeneric ? headers.indexOf(colGeneric) : -1;
        const labTestIdx = colLabTest ? headers.indexOf(colLabTest) : -1;
        const phaseIdx = colPhase ? headers.indexOf(colPhase) : -1;
        const investigationIdx = colInvestigation
            ? headers.indexOf(colInvestigation)
            : -1;
        const investigationTypeIdx = colInvestigationType
            ? headers.indexOf(colInvestigationType)
            : -1;
        const sourceTextIdx = colSourceText ? headers.indexOf(colSourceText) : -1;
        const medicines = await prisma_1.default.medicine_master.findMany({
            where: { is_active: true },
            select: { medicine_id: true, medicine_name: true, generic_name: true },
        });
        const medicineByName = new Map(medicines.map((m) => [normalize(m.medicine_name), m]));
        const medicineByGeneric = new Map(medicines
            .filter((m) => m.generic_name)
            .map((m) => [normalize(m.generic_name), m]));
        const labTests = await prisma_1.default.lab_test_master.findMany({
            where: { test_status: 1 },
            select: { lab_test_id: true, test_name: true },
        });
        const labTestByName = new Map(labTests.map((t) => [normalize(t.test_name), t]));
        const resolveMedicineId = (medicineName, genericName) => {
            const nameKey = normalize(medicineName);
            const genericKey = normalize(genericName);
            if (nameKey && medicineByName.has(nameKey)) {
                return medicineByName.get(nameKey).medicine_id;
            }
            if (genericKey && medicineByGeneric.has(genericKey)) {
                return medicineByGeneric.get(genericKey).medicine_id;
            }
            return null;
        };
        const resolveLabTestId = (testName) => {
            if (!testName)
                return null;
            const best = findBestLabTest(testName, labTestByName, labTests);
            return best?.lab_test_id ?? null;
        };
        let rowsProcessed = 0;
        let labMappingsUpserted = 0;
        let nonLabMappingsUpserted = 0;
        let medicinesUnmatched = 0;
        let labTestsUnmatched = 0;
        const unmatched = [];
        for (const row of raw.slice(1)) {
            const medicineName = medicineIdx !== -1 ? row[medicineIdx] : null;
            if (!medicineName || String(medicineName).trim() === "") {
                continue;
            }
            rowsProcessed += 1;
            const genericName = genericIdx !== -1 ? row[genericIdx] : null;
            const medicineId = resolveMedicineId(String(medicineName), genericName ? String(genericName) : null);
            if (!medicineId) {
                medicinesUnmatched += 1;
                unmatched.push(`Medicine not found: ${medicineName}`);
                continue;
            }
            const labTestName = labTestIdx !== -1 ? row[labTestIdx] : null;
            // A cell may list several tests separated by ";" (e.g.
            // "Pregnancy test; HBV screen; CBC"), so create one mapping
            // per individual test.
            const labTestsList = labTestName
                ? String(labTestName).split(";").map((t) => t.trim()).filter(Boolean)
                : [];
            for (const singleLabTest of labTestsList) {
                const labTestId = resolveLabTestId(singleLabTest);
                if (!labTestId) {
                    labTestsUnmatched += 1;
                    unmatched.push(`Lab test not found for medicine ${medicineName}: ${singleLabTest}`);
                    continue;
                }
                await prisma_1.default.drug_lab_monitoring.upsert({
                    where: {
                        medicine_id_lab_test_id_monitoring_phase: {
                            medicine_id: medicineId,
                            lab_test_id: labTestId,
                            monitoring_phase: (phaseIdx !== -1
                                ? String(row[phaseIdx])
                                : "BASELINE").trim() || "BASELINE",
                        },
                    },
                    update: {
                        source_test_text: sourceTextIdx !== -1
                            ? String(row[sourceTextIdx])
                            : null,
                        active_status: 1,
                    },
                    create: {
                        monitoring_id: crypto_1.default.randomUUID(),
                        medicine_id: medicineId,
                        lab_test_id: labTestId,
                        source_test_text: sourceTextIdx !== -1
                            ? String(row[sourceTextIdx])
                            : null,
                        monitoring_phase: (phaseIdx !== -1
                            ? String(row[phaseIdx])
                            : "BASELINE").trim() || "BASELINE",
                        active_status: 1,
                    },
                });
                labMappingsUpserted += 1;
            }
            const investigationName = investigationIdx !== -1 ? row[investigationIdx] : null;
            if (investigationName && String(investigationName).trim() !== "") {
                await prisma_1.default.drug_non_lab_investigation.upsert({
                    where: {
                        medicine_id_investigation_name: {
                            medicine_id: medicineId,
                            investigation_name: String(investigationName).trim(),
                        },
                    },
                    update: {
                        investigation_type: investigationTypeIdx !== -1
                            ? String(row[investigationTypeIdx])
                            : null,
                        active_status: 1,
                    },
                    create: {
                        investigation_id: crypto_1.default.randomUUID(),
                        medicine_id: medicineId,
                        investigation_name: String(investigationName).trim(),
                        investigation_type: investigationTypeIdx !== -1
                            ? String(row[investigationTypeIdx])
                            : null,
                        active_status: 1,
                    },
                });
                nonLabMappingsUpserted += 1;
            }
        }
        return {
            fileName,
            sheetName,
            rowsProcessed,
            labMappingsUpserted,
            nonLabMappingsUpserted,
            medicinesUnmatched,
            labTestsUnmatched,
            unmatched,
        };
    }
    async updatePlanInvestigationStatus(planId, cycleNumber, cycleDay, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const order = await this.repository.findPlanOrder(prisma_1.default, planId, cycleNumber, cycleDay);
        if (!order) {
            throw new Error("Cycle day order not found");
        }
        if (order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED) {
            throw new Error("This cycle day is already completed and can no longer be changed");
        }
        const updates = dto.updates ?? [];
        if (updates.length === 0) {
            return { updated: 0 };
        }
        if (updates.length > 100) {
            throw new Error("Too many investigation updates (maximum 100)");
        }
        if (updates.some((update) => !update.investigation_id && !update.lab_test_id)) {
            throw new Error("Each investigation update requires investigation_id or lab_test_id");
        }
        const updated = await this.repository.updatePlanOrderInvestigationStatus(prisma_1.default, order.plan_order_id, updates, actingUserId);
        return { updated };
    }
    async savePlanOrder(planId, cycleNumber, cycleDay, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`This chemotherapy course is already ${plan.treatment_status} - start a new plan from Treatment Plan`);
        }
        if (!Number.isInteger(cycleNumber) || cycleNumber < 1 || cycleNumber > plan.planned_cycles) {
            throw new Error(`Cycle must be between 1 and ${plan.planned_cycles} for this plan`);
        }
        if (!Number.isInteger(cycleDay) || cycleDay < 1) {
            throw new Error("Day must be at least 1");
        }
        const items = dto.items ?? [];
        const saveInvestigations = Array.isArray(dto.investigations);
        await this.assertPlanItemDrugs(items);
        if (saveInvestigations) {
            const keys = new Set();
            for (const row of dto.investigations) {
                if (!row.investigation_name?.trim()) {
                    throw new Error("Each investigation requires a name");
                }
                const key = normalizedInvestigationKey(row);
                if (keys.has(key)) {
                    throw new Error(`Duplicate investigation: ${row.investigation_name}`);
                }
                keys.add(key);
            }
        }
        if (dto.copied_from_order_id) {
            const source = await this.repository.findPlanOrderById(prisma_1.default, dto.copied_from_order_id);
            if (!source || source.chemotherapy_plan_id !== planId) {
                throw new Error("The order being copied is not on this plan");
            }
        }
        const orderId = await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            const lockedPlan = await this.repository.findPlanForUpdate(tx, planId);
            if (!lockedPlan || chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(lockedPlan.treatment_status)) {
                throw new Error(`This chemotherapy course is already ${lockedPlan?.treatment_status ?? "closed"} - start a new plan from Treatment Plan`);
            }
            const schedule = await (0, chemotherapy_schedule_1.computePlanSchedule)(tx, lockedPlan);
            const cycles = await this.ensurePlanCycles(tx, lockedPlan, actingUserId, schedule);
            const cycle = cycles.find((row) => row.cycle_number === cycleNumber);
            if (!cycle) {
                throw new Error(`Cycle ${cycleNumber} not found on this plan`);
            }
            if (chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)) {
                throw new Error(`Cycle ${cycleNumber} is already ${cycle.cycle_status} - its orders can no longer be changed`);
            }
            const existing = await this.repository.findPlanOrder(tx, planId, cycleNumber, cycleDay);
            if (existing?.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED) {
                throw new Error(`Cycle ${cycleNumber} / Day ${cycleDay} is already completed and can no longer be changed`);
            }
            if (existing?.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION) {
                throw new Error(`Cycle ${cycleNumber} / Day ${cycleDay} has been sent for administration and can no longer be changed`);
            }
            const saveHydration = Array.isArray(dto.hydration);
            const header = {
                ...(dto.encounter_no ? { encounter_no: dto.encounter_no } : {}),
                ...(dto.copied_from_order_id ? { copied_from_order_id: dto.copied_from_order_id } : {}),
                ...(saveHydration ? { hydration_saved: true } : {}),
                ...(saveInvestigations ? { investigations_saved: true } : {}),
                // Instructions left out (row edits, Discharge Medication
                // re-save) keep what was saved; empty text clears them.
                ...(dto.chemo_instructions !== undefined
                    ? { chemo_instructions: dto.chemo_instructions?.trim() || null }
                    : {}),
                ...(dto.additional_notes !== undefined
                    ? { additional_notes: dto.additional_notes?.trim() || null }
                    : {}),
                // The Start Date the doctor set for this cycle day (only this
                // day moves); left out = the kept / calculated date.
                ...(dto.planned_date ? { planned_date: new Date(dto.planned_date) } : {}),
                ...(dto.dosing
                    ? {
                        dosing_height_cm: dto.dosing.height_cm ?? null,
                        dosing_weight_kg: dto.dosing.weight_kg ?? null,
                        dosing_bsa: dto.dosing.bsa ?? null,
                        dosing_serum_creatinine: dto.dosing.serum_creatinine ?? null,
                        dosing_crcl: dto.dosing.crcl ?? null
                    }
                    : {})
            };
            let planOrderId;
            if (existing) {
                planOrderId = existing.plan_order_id;
                await this.repository.updatePlanOrder(tx, planOrderId, header);
            }
            else {
                planOrderId = await this.repository.generatePlanOrderId(tx);
                await this.repository.createPlanOrder(tx, {
                    plan_order_id: planOrderId,
                    chemotherapy_plan_id: planId,
                    chemotherapy_cycle_id: cycle.chemotherapy_cycle_id,
                    cycle_number: cycleNumber,
                    cycle_day: cycleDay,
                    order_status: chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED,
                    created_by: actingUserId,
                    ...header
                });
            }
            // The cycle's current day is the one last ordered.
            if (cycle.cycle_day !== cycleDay) {
                await this.repository.updateCycle(tx, cycle.chemotherapy_cycle_id, { cycle_day: cycleDay, updated_by: actingUserId });
            }
            await this.repository.deactivatePlanOrderItems(tx, planOrderId);
            const itemIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_ITEM, items.length);
            for (const [index, item] of items.entries()) {
                await this.repository.createPlanItem(tx, planItemCreateData(planId, itemIds[index], item, actingUserId, {
                    plan_order_id: planOrderId,
                    cycle_day: cycleDay
                }));
            }
            if (saveHydration) {
                const rows = dto.hydration;
                await this.repository.deletePlanOrderHydration(tx, planOrderId);
                const hydrationIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_HYDRATION, rows.length);
                for (const [index, row] of rows.entries()) {
                    await this.repository.createPlanHydration(tx, {
                        ...planHydrationCreateData(planId, hydrationIds[index], index, row, actingUserId),
                        plan_order_id: planOrderId
                    });
                }
            }
            if (saveInvestigations) {
                const rows = dto.investigations;
                /* The tab replaces its rows with the submitted list. Rows that
                   were already ordered (status / lab links set by the order or
                   Discharge flow) are matched by normalized_key so a re-save
                   never drops an ORDERED investigation back to PLANNED. */
                const carriedByKey = new Map((await this.repository.listPlanOrderInvestigations(tx, planOrderId))
                    .map((row) => [row.normalized_key, row]));
                await this.repository.deletePlanOrderInvestigations(tx, planOrderId);
                const investigationIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.PLAN_INVESTIGATION, rows.length);
                for (const [index, row] of rows.entries()) {
                    await this.repository.createPlanOrderInvestigation(tx, planInvestigationCreateData(planId, investigationIds[index], index, row, actingUserId, planOrderId, carriedByKey.get(normalizedInvestigationKey(row))));
                }
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_order",
                entity_id: planOrderId,
                action: existing ? audit_types_1.AUDIT_ACTION.UPDATE : audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: lockedPlan.patient_id,
                branch_id: lockedPlan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    cycle_number: cycleNumber,
                    cycle_day: cycleDay,
                    item_count: items.length,
                    hydration_count: saveHydration ? dto.hydration.length : null,
                    investigation_count: saveInvestigations ? dto.investigations.length : null,
                    copied_from_order_id: dto.copied_from_order_id ?? null,
                    encounter_no: dto.encounter_no ?? null
                })
            });
            return planOrderId;
        }, { timeout: 30000 });
        return this.repository.findPlanOrderWithRows(orderId);
    }
    /*
     * Called when the consultation is submitted: sends the cycle day
     * order(s) saved in this encounter for administration. Each becomes
     * IN_ADMINISTRATION (read-only) with one PENDING administration row per
     * tracked medicine; the plan moves PLANNED -> ACTIVE and the cycle
     * PLANNED -> APPROVED -> IN_PROGRESS. The day itself is completed from
     * the Administration tab (completeAdministrationDay) once every medicine
     * is resolved. A day with no tracked medicine - or ordered on a cycle
     * that has since closed - is completed right away, as before.
     * Calling it again for the same encounter changes nothing.
     */
    async completePlanOrders(planId, encounterNo, actingUserId) {
        if (!encounterNo?.trim()) {
            throw new Error("encounter_no is required");
        }
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const lastDay = await this.lastMedicationDay(plan);
        return prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            const lockedPlan = await this.repository.findPlanForUpdate(tx, planId);
            if (!lockedPlan) {
                throw new Error("Chemotherapy plan not found");
            }
            const orders = await this.repository.findPlanOrdersForEncounter(tx, planId, encounterNo);
            const pending = orders.filter((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED);
            const result = {
                released_orders: [],
                completed_orders: [],
                completed_cycles: [],
                plan_completed: false,
                treatment_status: lockedPlan.treatment_status
            };
            if (pending.length === 0) {
                return result;
            }
            if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(lockedPlan.treatment_status)) {
                throw new Error(`Cannot complete an order on a plan that is already ${lockedPlan.treatment_status}`);
            }
            // Starting the course (PLANNED -> ACTIVE) requires consent.
            if (lockedPlan.treatment_status === chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
                await this.assertPlanConsent(planId, !!lockedPlan.consent_taken, tx);
            }
            const now = new Date();
            const treatmentDate = todayInTz(await (0, timezone_1.getBranchTimezone)(lockedPlan.branch_id));
            if (lockedPlan.treatment_status === chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
                await this.repository.updatePlan(tx, planId, { treatment_status: chemotherapy_constants_1.PLAN_STATUS.ACTIVE, updated_by: actingUserId });
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_plan",
                    entity_id: planId,
                    action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                    performed_by: actingUserId,
                    patient_id: lockedPlan.patient_id,
                    branch_id: lockedPlan.branch_id,
                    change_summary: (0, audit_service_1.summarizeStatusChange)(chemotherapy_constants_1.PLAN_STATUS.PLANNED, chemotherapy_constants_1.PLAN_STATUS.ACTIVE, "First cycle day ordered")
                });
            }
            for (const order of pending) {
                const label = `Cycle ${order.cycle_number} / Day ${order.cycle_day}`;
                const cycle = await this.repository.findCycleForUpdate(tx, order.chemotherapy_cycle_id);
                const cycleOpen = !!cycle && !chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status);
                if (cycle && cycleOpen) {
                    await this.advanceCycle(tx, lockedPlan, cycle, chemotherapy_constants_1.CYCLE_STATUS.IN_PROGRESS, actingUserId, now, `${label} ordered`);
                }
                const items = cycleOpen
                    ? await this.repository.findOrderItemsForAdministration(tx, order.plan_order_id, chemotherapy_constants_1.ADMINISTERED_DRUG_ROLES)
                    : [];
                if (items.length === 0) {
                    await this.repository.updatePlanOrder(tx, order.plan_order_id, {
                        order_status: chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED,
                        completed_at: now
                    });
                    result.completed_orders.push({ plan_order_id: order.plan_order_id, cycle_number: order.cycle_number, cycle_day: order.cycle_day });
                    if (cycleOpen && await this.closeCycleIfDone(tx, lockedPlan, order.chemotherapy_cycle_id, lastDay, actingUserId, now)) {
                        result.completed_cycles.push(order.cycle_number);
                    }
                    continue;
                }
                const administrationIds = await (0, idGenerator_1.generateIdBatch)(tx, chemotherapy_constants_1.ID_ENTITY.ADMINISTRATION, items.length);
                await this.repository.createAdministrations(tx, items.map((item, index) => ({
                    administration_id: administrationIds[index],
                    chemotherapy_cycle_id: order.chemotherapy_cycle_id,
                    chemotherapy_plan_item_id: item.chemotherapy_plan_item_id,
                    plan_order_id: order.plan_order_id,
                    administration_day: order.cycle_day,
                    administration_date: treatmentDate,
                    administration_route: item.administration_route,
                    infusion_rate: item.infusion_rate,
                    infusion_duration_minutes: item.infusion_duration_minutes,
                    administration_status: chemotherapy_constants_1.ADMINISTRATION_STATUS.PENDING,
                    created_by: actingUserId
                })));
                await this.repository.updatePlanOrder(tx, order.plan_order_id, {
                    order_status: chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION
                });
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_plan_order",
                    entity_id: order.plan_order_id,
                    action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                    performed_by: actingUserId,
                    patient_id: lockedPlan.patient_id,
                    branch_id: lockedPlan.branch_id,
                    change_summary: (0, audit_service_1.summarizeStatusChange)(chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED, chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION, `${label} sent for administration (${items.length} medicine${items.length === 1 ? "" : "s"})`)
                });
                result.released_orders.push({
                    plan_order_id: order.plan_order_id,
                    cycle_number: order.cycle_number,
                    cycle_day: order.cycle_day,
                    medicine_count: items.length
                });
            }
            const recount = await this.recountPlanCycles(tx, planId, actingUserId);
            result.plan_completed = recount.planCompleted;
            result.treatment_status = recount.treatmentStatus;
            return result;
        }, { timeout: 30000 });
    }
    // Walks a cycle forward to target through its legal transitions only
    // (PLANNED -> APPROVED -> IN_PROGRESS -> COMPLETED), stamping approval,
    // start and completion. A completed cycle that has a successor records
    // the next cycle's due date (start + cycle interval) on both rows.
    // Returns the status reached.
    async advanceCycle(tx, plan, cycle, target, actingUserId, now, note) {
        const from = (cycle.cycle_status ?? chemotherapy_constants_1.CYCLE_STATUS.PLANNED);
        let status = from;
        const steps = [];
        while (status !== target) {
            const next = nextCycleStepTowards(status, target);
            if (!next) {
                break;
            }
            steps.push(next);
            status = next;
        }
        if (steps.length === 0) {
            return status;
        }
        const startDate = cycle.actual_date ?? todayInTz(await (0, timezone_1.getBranchTimezone)(plan.branch_id));
        const interval = cycle.cycle_interval_days ?? plan.cycle_interval_days ?? 0;
        const nextCycleDate = status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED && interval > 0 && cycle.cycle_number < plan.planned_cycles
            ? addDays(startDate, interval)
            : null;
        await this.repository.updateCycle(tx, cycle.chemotherapy_cycle_id, {
            cycle_status: status,
            updated_by: actingUserId,
            ...(steps.includes(chemotherapy_constants_1.CYCLE_STATUS.APPROVED) ? { physician_approved: true, approval_date: now } : {}),
            ...(!cycle.actual_date ? { actual_date: startDate } : {}),
            ...(status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED
                ? {
                    cycle_completed: true,
                    completion_date: now,
                    completion_status: "COMPLETED",
                    ...(nextCycleDate ? { next_cycle_date: nextCycleDate } : {})
                }
                : {})
        });
        if (nextCycleDate) {
            const successor = (await this.repository.findAllCyclesForPlan(tx, plan.chemotherapy_plan_id)).find((row) => row.cycle_number === cycle.cycle_number + 1 &&
                row.active_status === 1 &&
                !chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(row.cycle_status));
            if (successor) {
                await this.repository.updateCycle(tx, successor.chemotherapy_cycle_id, { next_cycle_date: nextCycleDate, updated_by: actingUserId });
            }
        }
        await (0, audit_service_1.logAudit)(tx, {
            entity_type: "chemotherapy_cycle",
            entity_id: cycle.chemotherapy_cycle_id,
            action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
            performed_by: actingUserId,
            patient_id: plan.patient_id,
            branch_id: plan.branch_id,
            change_summary: (0, audit_service_1.summarizeStatusChange)(from, status, note)
        });
        return status;
    }
    // A cycle closes once none of its days is still being administered and
    // a COMPLETED order covers its last medication day - whichever of its
    // days completes last. Returns true when this call closed it.
    async closeCycleIfDone(tx, plan, cycleId, lastDay, actingUserId, now) {
        const cycle = await this.repository.findCycleForUpdate(tx, cycleId);
        if (!cycle || chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)) {
            return false;
        }
        const orders = await this.repository.findPlanOrdersForCycle(tx, cycleId);
        const stillOpen = orders.some((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION);
        const lastDayDone = orders.some((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED && order.cycle_day >= lastDay);
        if (stillOpen || !lastDayDone) {
            return false;
        }
        const status = await this.advanceCycle(tx, plan, cycle, chemotherapy_constants_1.CYCLE_STATUS.COMPLETED, actingUserId, now, `Cycle ${cycle.cycle_number} completed`);
        return status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED;
    }
    // Closing a cycle or the whole plan by status change: its days still in
    // administration are completed, their PENDING medicines recorded as
    // CANCELLED with the closing reason.
    async closeOpenAdministrationDays(tx, planId, cycleId, reason, actingUserId) {
        const open = await this.repository.findPlanOrdersByStatus(tx, planId, chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION, cycleId);
        if (open.length === 0) {
            return;
        }
        await this.repository.cancelPendingAdministrations(tx, open.map((order) => order.plan_order_id), reason, actingUserId);
        for (const order of open) {
            await this.repository.updatePlanOrder(tx, order.plan_order_id, {
                order_status: chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED,
                completed_at: new Date()
            });
        }
    }
    // Creates the plan's cycle rows 1..planned_cycles (PLANNED, dated from
    // the start date by the cycle interval) the first time they're needed,
    // re-activating any earlier row and retiring untouched PLANNED rows
    // beyond planned_cycles (e.g. after a protocol switch).
    async ensurePlanCycles(tx, plan, actingUserId, schedule = []) {
        const existing = await this.repository.findAllCyclesForPlan(tx, plan.chemotherapy_plan_id);
        const interval = plan.cycle_interval_days ?? 0;
        for (let number = 1; number <= plan.planned_cycles; number++) {
            const row = existing.find((cycle) => cycle.cycle_number === number);
            if (!row) {
                // The cycle starts on its scheduled Day 1 (older plans
                // without a schedule: start + (cycle - 1) x interval).
                const scheduledDayOne = schedule.find((day) => day.cycle_number === number && day.cycle_day === 1);
                const plannedDate = scheduledDayOne ? new Date(scheduledDayOne.planned_date) : new Date(plan.treatment_start_date);
                if (!scheduledDayOne) {
                    plannedDate.setUTCDate(plannedDate.getUTCDate() + (number - 1) * interval);
                }
                await this.repository.createCycle(tx, {
                    chemotherapy_cycle_id: await this.repository.generateCycleId(tx),
                    chemotherapy_plan_id: plan.chemotherapy_plan_id,
                    cycle_number: number,
                    planned_date: plannedDate,
                    cycle_interval_days: plan.cycle_interval_days ?? null,
                    cycle_status: chemotherapy_constants_1.CYCLE_STATUS.PLANNED,
                    completion_status: "PENDING",
                    created_by: actingUserId
                });
            }
            else if (row.active_status !== 1) {
                await this.repository.updateCycle(tx, row.chemotherapy_cycle_id, { active_status: 1, updated_by: actingUserId });
            }
        }
        for (const row of existing) {
            if (row.cycle_number > plan.planned_cycles && row.active_status === 1 && row.cycle_status === chemotherapy_constants_1.CYCLE_STATUS.PLANNED) {
                await this.repository.updateCycle(tx, row.chemotherapy_cycle_id, { active_status: 0, updated_by: actingUserId });
            }
        }
        return (await this.repository.findAllCyclesForPlan(tx, plan.chemotherapy_plan_id))
            .filter((cycle) => cycle.active_status === 1);
    }
    // completed_cycles is recounted from the cycle rows (never
    // incremented), and the plan is COMPLETED once every planned cycle is
    // COMPLETED or CANCELLED. Shared by order completion and
    // changeCycleStatus, under the plan row lock.
    async recountPlanCycles(tx, planId, actingUserId) {
        await this.repository.lockPlan(tx, planId);
        const plan = await this.repository.findPlanForUpdate(tx, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const cycles = (await this.repository.findAllCyclesForPlan(tx, planId))
            .filter((cycle) => cycle.active_status === 1 && cycle.cycle_number <= plan.planned_cycles);
        const completed = cycles.filter((cycle) => cycle.cycle_status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED).length;
        const closed = cycles.filter((cycle) => chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)).length;
        const isOpen = !chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status);
        // A course with a cycle day still being administered stays open.
        const inAdministration = isOpen && closed >= plan.planned_cycles
            ? (await this.repository.findPlanOrdersByStatus(tx, planId, chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION)).length
            : 0;
        const planCompleted = isOpen && closed >= plan.planned_cycles && inAdministration === 0;
        await this.repository.updatePlan(tx, planId, {
            completed_cycles: completed,
            ...(planCompleted ? { treatment_status: chemotherapy_constants_1.PLAN_STATUS.COMPLETED, updated_by: actingUserId } : {})
        });
        if (planCompleted) {
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan",
                entity_id: planId,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeStatusChange)(plan.treatment_status ?? chemotherapy_constants_1.PLAN_STATUS.ACTIVE, chemotherapy_constants_1.PLAN_STATUS.COMPLETED, "All planned cycles completed")
            });
        }
        return {
            completedCycles: completed,
            planCompleted,
            treatmentStatus: planCompleted ? chemotherapy_constants_1.PLAN_STATUS.COMPLETED : plan.treatment_status
        };
    }
    // A cycle's last medication day: the highest of its medication days.
    async lastMedicationDay(plan) {
        const days = await this.medicationDays(plan);
        return days[days.length - 1] ?? 1;
    }
    // A cycle's medication days, ascending: the source protocol's item days
    // (administration_day ?? cycle_day ?? 1), as the Chemotherapy Order tab
    // lists them; else 1..no_of_days; else the plan's baseline item days.
    async medicationDays(plan) {
        const protocol = plan.source_protocol_id
            ? await this.repository.findRegimenProtocolById(plan.source_protocol_id)
            : null;
        const itemDay = (item) => {
            const day = Number(item.administration_day ?? item.cycle_day ?? 1);
            return Number.isFinite(day) && day > 0 ? day : 1;
        };
        const distinct = (days) => [...new Set(days)].sort((a, b) => a - b);
        const protocolDays = (protocol?.chemotherapy_regimen_protocol_items ?? []).map(itemDay);
        if (protocolDays.length > 0) {
            return distinct(protocolDays);
        }
        if (protocol?.no_of_days && protocol.no_of_days > 0) {
            return Array.from({ length: protocol.no_of_days }, (_, index) => index + 1);
        }
        const baseline = await this.repository.findPlanById(plan.chemotherapy_plan_id);
        const baselineDays = (baseline?.chemotherapy_plan_items ?? []).map(itemDay);
        return baselineDays.length > 0 ? distinct(baselineDays) : [1];
    }
    // ---------------------------------------------------------------
    // Plan item helpers
    // ---------------------------------------------------------------
    // Every drug is a medicine_master entry or a name the doctor typed for
    // this patient; typed names are never added to medicine_master.
    async assertPlanItemDrugs(items) {
        for (const item of items) {
            if (item.medicine_id) {
                const medicine = await this.repository.findMedicineById(item.medicine_id);
                if (!medicine) {
                    throw new Error(`Medicine not found: ${item.medicine_id}`);
                }
            }
            else if (!item.drug_name?.trim()) {
                throw new Error("Each drug needs a medicine from the list or a typed drug name");
            }
        }
    }
    // A cycle day order's rows can change until that day is completed; the
    // baseline (the plan's protocol copy) only while the plan is PLANNED.
    async assertPlanItemEditable(plan, item, action) {
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Plan items can't be ${action} on a plan that is already ${plan.treatment_status}`);
        }
        if (!item.plan_order_id) {
            if (plan.treatment_status !== chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
                throw new Error(`Plan items can only be ${action} while the plan is still PLANNED`);
            }
            return;
        }
        const order = await this.repository.findPlanOrderById(prisma_1.default, item.plan_order_id);
        if (order?.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED) {
            throw new Error(`Cycle ${order.cycle_number} / Day ${order.cycle_day} is already completed - its drugs can't be ${action}`);
        }
        if (order?.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION) {
            throw new Error(`Cycle ${order.cycle_number} / Day ${order.cycle_day} has been sent for administration - its drugs can't be ${action}`);
        }
    }
    // ---------------------------------------------------------------
    // Cycles
    // ---------------------------------------------------------------
    async createCycle(planId, dto, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
            throw new Error(`Cannot create a cycle for a plan that is already ${plan.treatment_status}`);
        }
        if (!dto.cycle_number || dto.cycle_number < 1) {
            throw new Error("cycle_number must be at least 1");
        }
        const cycleId = await prisma_1.default.$transaction(async (tx) => {
            const newCycleId = await this.repository.generateCycleId(tx);
            await this.repository.createCycle(tx, {
                chemotherapy_cycle_id: newCycleId,
                chemotherapy_plan_id: planId,
                cycle_number: dto.cycle_number,
                cycle_day: dto.cycle_day ?? null,
                planned_date: new Date(dto.planned_date),
                cycle_interval_days: dto.cycle_interval_days ?? plan.cycle_interval_days ?? null,
                cycle_status: chemotherapy_constants_1.CYCLE_STATUS.PLANNED,
                completion_status: "PENDING"
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_cycle",
                entity_id: newCycleId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ chemotherapy_plan_id: planId, cycle_number: dto.cycle_number, planned_date: dto.planned_date })
            });
            return newCycleId;
        });
        return this.getCycle(cycleId);
    }
    async getCycle(cycleId) {
        const cycle = await this.repository.findCycleById(cycleId);
        if (!cycle) {
            throw new Error("Chemotherapy cycle not found");
        }
        return cycle;
    }
    async listCyclesForPlan(planId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        return this.repository.listCyclesForPlan(planId);
    }
    async updateCycle(cycleId, dto, actingUserId) {
        const cycle = await this.repository.findCycleForUpdate(prisma_1.default, cycleId);
        if (!cycle) {
            throw new Error("Chemotherapy cycle not found");
        }
        if (chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)) {
            throw new Error(`Cannot update a cycle that is already ${cycle.cycle_status}`);
        }
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, cycle.chemotherapy_plan_id);
        const cycleChanges = {
            ...(dto.planned_date !== undefined ? { planned_date: new Date(dto.planned_date) } : {}),
            ...(dto.treatment_delay !== undefined ? { treatment_delay: dto.treatment_delay } : {}),
            ...(dto.delay_days !== undefined ? { delay_days: dto.delay_days } : {}),
            ...(dto.delay_reason !== undefined ? { delay_reason: dto.delay_reason } : {}),
            ...(dto.rescheduled_date !== undefined ? { rescheduled_date: dto.rescheduled_date ? new Date(dto.rescheduled_date) : null } : {}),
            ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {})
        };
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.updateCycle(tx, cycleId, cycleChanges);
            if (Object.keys(cycleChanges).length > 0) {
                await (0, audit_service_1.logAudit)(tx, {
                    entity_type: "chemotherapy_cycle",
                    entity_id: cycleId,
                    action: audit_types_1.AUDIT_ACTION.UPDATE,
                    performed_by: actingUserId,
                    patient_id: plan?.patient_id,
                    branch_id: plan?.branch_id,
                    change_summary: (0, audit_service_1.diffFields)(cycle, cycleChanges)
                });
            }
        });
        return this.getCycle(cycleId);
    }
    async changeCycleStatus(cycleId, dto, actingUserId) {
        const cycle = await this.repository.findCycleForUpdate(prisma_1.default, cycleId);
        if (!cycle) {
            throw new Error("Chemotherapy cycle not found");
        }
        if (!isCycleStatus(dto.status)) {
            throw new Error(`status must be one of: ${Object.values(chemotherapy_constants_1.CYCLE_STATUS).join(", ")}`);
        }
        const current = cycle.cycle_status;
        const allowed = chemotherapy_constants_1.CYCLE_STATUS_TRANSITIONS[current] ?? [];
        if (!allowed.includes(dto.status)) {
            throw new Error(`Cannot transition cycle from ${current} to ${dto.status}`);
        }
        if (dto.status === chemotherapy_constants_1.CYCLE_STATUS.CANCELLED && !dto.reason?.trim()) {
            throw new Error("A reason is required to cancel a cycle");
        }
        const planForContext = await this.repository.findPlanForUpdate(prisma_1.default, cycle.chemotherapy_plan_id);
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, cycle.chemotherapy_plan_id);
            // Re-read under the plan lock: the cycle may have closed since.
            const lockedCycle = await this.repository.findCycleForUpdate(tx, cycleId);
            if (!lockedCycle || lockedCycle.cycle_status !== cycle.cycle_status) {
                throw new Error(`Cycle ${cycle.cycle_number} changed to ${lockedCycle?.cycle_status ?? "another status"} meanwhile - reload and try again`);
            }
            const now = new Date();
            // A closed cycle leaves none of its days half administered.
            if (dto.status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED || dto.status === chemotherapy_constants_1.CYCLE_STATUS.CANCELLED) {
                await this.closeOpenAdministrationDays(tx, cycle.chemotherapy_plan_id, cycleId, `Cycle ${dto.status.toLowerCase()}${dto.reason?.trim() ? `: ${dto.reason.trim()}` : ""}`, actingUserId);
            }
            await this.repository.updateCycle(tx, cycleId, {
                cycle_status: dto.status,
                ...(dto.status === chemotherapy_constants_1.CYCLE_STATUS.APPROVED ? { physician_approved: true, approval_date: now } : {}),
                ...(dto.status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED ? { cycle_completed: true, completion_date: now, completion_status: "COMPLETED" } : {}),
                ...(dto.status === chemotherapy_constants_1.CYCLE_STATUS.CANCELLED ? { cancellation_reason: dto.reason, completion_status: "CANCELLED" } : {}),
                ...(dto.status === chemotherapy_constants_1.CYCLE_STATUS.DELAYED ? { treatment_delay: true, delay_reason: dto.reason } : {}),
                remarks: appendNote(cycle.remarks, dto.reason && dto.status !== chemotherapy_constants_1.CYCLE_STATUS.CANCELLED && dto.status !== chemotherapy_constants_1.CYCLE_STATUS.DELAYED ? `[${dto.status}] ${dto.reason}` : null)
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_cycle",
                entity_id: cycleId,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                patient_id: planForContext?.patient_id,
                branch_id: planForContext?.branch_id,
                change_summary: (0, audit_service_1.summarizeStatusChange)(current, dto.status, dto.reason)
            });
            // A closed cycle may close the course.
            if (dto.status === chemotherapy_constants_1.CYCLE_STATUS.COMPLETED || dto.status === chemotherapy_constants_1.CYCLE_STATUS.CANCELLED) {
                await this.recountPlanCycles(tx, cycle.chemotherapy_plan_id, actingUserId);
            }
        });
        return this.getCycle(cycleId);
    }
    // ---------------------------------------------------------------
    // Administration - the only sub-record that mutates cycle/plan status
    // as a side effect (first drug of a cycle moves it to IN_PROGRESS,
    // first drug of a plan moves it to ACTIVE). Never editable/deletable
    // once recorded.
    // ---------------------------------------------------------------
    async recordAdministration(cycleId, dto, actingUserId) {
        const cycle = await this.repository.findCycleForUpdate(prisma_1.default, cycleId);
        if (!cycle) {
            throw new Error("Chemotherapy cycle not found");
        }
        if (!chemotherapy_constants_1.CYCLE_ADMINISTRABLE_STATUSES.includes(cycle.cycle_status)) {
            throw new Error(`Cannot record administration for a cycle in status ${cycle.cycle_status} - the cycle must be APPROVED or IN_PROGRESS`);
        }
        const planItem = await this.repository.findPlanItemById(dto.chemotherapy_plan_item_id);
        if (!planItem) {
            throw new Error("Plan item not found");
        }
        if (planItem.chemotherapy_plan_id !== cycle.chemotherapy_plan_id) {
            throw new Error("This drug does not belong to the plan this cycle is on");
        }
        // A cycle day order's drug is given in that cycle only.
        if (planItem.plan_order_id) {
            const order = await this.repository.findPlanOrderById(prisma_1.default, planItem.plan_order_id);
            if (order && order.chemotherapy_cycle_id !== cycleId) {
                throw new Error(`This drug was ordered for Cycle ${order.cycle_number} / Day ${order.cycle_day}, not this cycle`);
            }
            // Submitted days are tracked on the Administration sheet.
            if (order && await this.repository.countAdministrationsForOrder(prisma_1.default, order.plan_order_id) > 0) {
                throw new Error(`Cycle ${order.cycle_number} / Day ${order.cycle_day} is tracked on the administration sheet - update the drug's status there`);
            }
        }
        const administrationId = await prisma_1.default.$transaction(async (tx) => {
            const newId = await this.repository.generateAdministrationId(tx);
            await this.repository.createAdministration(tx, {
                administration_id: newId,
                chemotherapy_cycle_id: cycleId,
                chemotherapy_plan_item_id: dto.chemotherapy_plan_item_id,
                administration_date: new Date(dto.administration_date),
                administration_start_time: dto.administration_start_time ? new Date(dto.administration_start_time) : null,
                administration_end_time: dto.administration_end_time ? new Date(dto.administration_end_time) : null,
                administered_dose: dto.administered_dose ?? null,
                administered_dose_unit: dto.administered_dose_unit ?? null,
                administration_route: dto.administration_route ?? null,
                infusion_rate: dto.infusion_rate ?? null,
                infusion_duration_minutes: dto.infusion_duration_minutes ?? null,
                infusion_completed: dto.infusion_completed ?? false,
                administered_by: dto.administered_by ?? null,
                verified_by: dto.verified_by ?? null,
                iv_site: dto.iv_site ?? null,
                iv_access_type: dto.iv_access_type ?? null,
                cannula_size: dto.cannula_size ?? null,
                peripheral_line: dto.peripheral_line ?? false,
                central_line: dto.central_line ?? false,
                picc_line: dto.picc_line ?? false,
                port_used: dto.port_used ?? false,
                pump_used: dto.pump_used ?? false,
                pump_serial_no: dto.pump_serial_no ?? null,
                oxygen_support: dto.oxygen_support ?? false,
                steroid_given: dto.steroid_given ?? false,
                antihistamine_given: dto.antihistamine_given ?? false,
                antiemetic_given: dto.antiemetic_given ?? false,
                hydration_given: dto.hydration_given ?? false,
                emergency_medication_given: dto.emergency_medication_given ?? false,
                treatment_stopped: dto.treatment_stopped ?? false,
                interruption_reason: dto.interruption_reason ?? null,
                doctor_informed: dto.doctor_informed ?? false,
                nursing_notes: dto.nursing_notes ?? null,
                administration_status: dto.administration_status ?? "Completed",
                remarks: dto.remarks ?? null,
                created_by: actingUserId
            });
            if (cycle.cycle_status === chemotherapy_constants_1.CYCLE_STATUS.APPROVED) {
                await this.repository.updateCycle(tx, cycleId, { cycle_status: chemotherapy_constants_1.CYCLE_STATUS.IN_PROGRESS });
            }
            const plan = await this.repository.findPlanForUpdate(tx, cycle.chemotherapy_plan_id);
            if (plan && plan.treatment_status === chemotherapy_constants_1.PLAN_STATUS.PLANNED) {
                await this.repository.updatePlan(tx, plan.chemotherapy_plan_id, { treatment_status: chemotherapy_constants_1.PLAN_STATUS.ACTIVE });
            }
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_administration",
                entity_id: newId,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    chemotherapy_cycle_id: cycleId,
                    chemotherapy_plan_item_id: dto.chemotherapy_plan_item_id,
                    administered_dose: dto.administered_dose ?? null,
                    administered_dose_unit: dto.administered_dose_unit ?? null
                })
            });
            return newId;
        });
        return this.repository.listAdministrationsForCycle(cycleId).then((rows) => rows.find((r) => r.administration_id === administrationId) ?? rows[rows.length - 1]);
    }
    async listAdministrations(cycleId) {
        await this.getCycle(cycleId);
        return this.repository.listAdministrationsForCycle(cycleId);
    }
    // ---------------------------------------------------------------
    // Administration sheet - a cycle day's medicines and their status
    // (PENDING -> GIVEN / SKIPPED / CANCELLED). Once none is PENDING the
    // day is completed from the patient's Administration tab, which closes
    // its order, then its cycle on the last medication day, then the course.
    // ---------------------------------------------------------------
    /*
     * The sheet for one cycle day: the requested one, else the day being
     * administered (oldest first), else the day being ordered, else the
     * latest completed one. Also carries the cycle progress, completed
     * cycles and the plan's post-treatment medicines the tab shows.
     */
    async getAdministrationSheet(planId, selection = {}) {
        const plan = await this.repository.findPlanById(planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const [orders, medicationDays, dischargeItems] = await Promise.all([
            this.repository.listPlanOrders([planId]),
            this.medicationDays(plan),
            this.repository.findPlanDischargeItems(planId)
        ]);
        const lastDay = medicationDays[medicationDays.length - 1] ?? 1;
        const planOpen = !chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status);
        const cycles = plan.chemotherapy_cycle.filter((cycle) => cycle.cycle_number <= plan.planned_cycles);
        const cycleClosed = (cycleId) => chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycles.find((cycle) => cycle.chemotherapy_cycle_id === cycleId)?.cycle_status);
        const wantsDay = Boolean(selection.cycle_number && selection.cycle_day);
        const requested = wantsDay
            ? orders.find((order) => order.cycle_number === selection.cycle_number && order.cycle_day === selection.cycle_day)
            : undefined;
        if (wantsDay && !requested) {
            throw new Error(`No order has been saved for Cycle ${selection.cycle_number} / Day ${selection.cycle_day}`);
        }
        const day = requested
            ?? orders.find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION)
            ?? (planOpen
                ? orders.find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED && !cycleClosed(order.chemotherapy_cycle_id))
                : undefined)
            ?? [...orders].reverse().find((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED)
            ?? null;
        const roleRank = (role) => {
            const rank = chemotherapy_constants_1.ADMINISTERED_DRUG_ROLES.indexOf(role ?? "");
            return rank === -1 ? chemotherapy_constants_1.ADMINISTERED_DRUG_ROLES.length : rank;
        };
        const drugFields = (item) => ({
            chemotherapy_plan_item_id: item.chemotherapy_plan_item_id,
            drug_role: item.drug_role,
            drug_sequence: item.drug_sequence,
            drug_name: item.medicine_master?.medicine_name || item.medicine_master?.generic_name || item.drug_name || "Unnamed drug",
            brand_name: item.medicine_master?.brand_name ?? null,
            generic_name: item.medicine_master?.generic_name ?? null,
            protocol_dose: toNumber(item.protocol_dose),
            protocol_dose_unit: item.protocol_dose_unit,
            calculated_dose: toNumber(item.calculated_dose),
            calculated_dose_unit: item.calculated_dose_unit,
            administration_route: item.administration_route,
            dilution_solution: item.dilution_solution,
            dilution_volume: item.dilution_volume,
            infusion_rate: item.infusion_rate,
            infusion_type: item.infusion_type,
            infusion_duration_minutes: item.infusion_duration_minutes,
            frequency: item.frequency,
            timing_relative_to_primary: item.timing_relative_to_primary,
            administration_detail: item.administration_detail,
            item_remarks: item.remarks
        });
        const rows = day ? await this.repository.listAdministrationsForOrders([day.plan_order_id]) : [];
        // A day without rows is a draft (its medicines will start PENDING)
        // or a day completed before administration was tracked.
        const items = rows.length > 0
            ? rows.map((row) => ({
                ...drugFields(row.chemotherapy_plan_items),
                administration_id: row.administration_id,
                status: (row.administration_status ?? chemotherapy_constants_1.ADMINISTRATION_STATUS.PENDING),
                status_reason: row.status_reason,
                remarks: row.remarks,
                administered_by: row.administered_by,
                administered_by_name: personName(row.employees_chemotherapy_administration_administered_byToemployees),
                given_at: row.administration_end_time,
                updated_at: row.updated_at
            }))
            : day
                ? (await this.repository.findPlanOrderItems(day.plan_order_id))
                    .filter((item) => chemotherapy_constants_1.ADMINISTERED_DRUG_ROLES.includes(item.drug_role))
                    .map((item) => ({
                    ...drugFields(item),
                    administration_id: null,
                    status: day.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED ? "NOT_RECORDED" : chemotherapy_constants_1.ADMINISTRATION_STATUS.PENDING,
                    status_reason: null,
                    remarks: null,
                    administered_by: null,
                    administered_by_name: null,
                    given_at: null,
                    updated_at: null
                }))
                : [];
        items.sort((a, b) => roleRank(a.drug_role) - roleRank(b.drug_role) || a.drug_sequence - b.drug_sequence);
        const count = (status) => items.filter((item) => item.status === status).length;
        const summary = {
            total: items.length,
            pending: count(chemotherapy_constants_1.ADMINISTRATION_STATUS.PENDING),
            given: count(chemotherapy_constants_1.ADMINISTRATION_STATUS.GIVEN),
            skipped: count(chemotherapy_constants_1.ADMINISTRATION_STATUS.SKIPPED),
            cancelled: count(chemotherapy_constants_1.ADMINISTRATION_STATUS.CANCELLED)
        };
        // Day boundaries (which cycle-day is "today") follow the PLAN'S BRANCH
        // timezone (branch.timezone), never the server's or a fixed offset.
        const branchTz = await (0, timezone_1.getBranchTimezone)(plan.branch_id);
        const today = (0, timezone_1.getTodayIn)(branchTz);
        const inAdministration = day?.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION;
        const treatmentStatus = !day
            ? null
            : day.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED
                ? "AWAITING_ORDER"
                : day.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED
                    ? "COMPLETED"
                    : summary.pending === summary.total
                        ? "NOT_STARTED"
                        : "IN_PROGRESS";
        const treatmentDate = rows.length > 0
            ? dateOnly(rows[0].administration_date)
            : day?.completed_at ?? day?.created_at
                ? dateOfInTz((day.completed_at ?? day.created_at), branchTz)
                : null;
        // What completing this day would close, for the confirmation.
        const cycleOrders = day ? orders.filter((order) => order.chemotherapy_cycle_id === day.chemotherapy_cycle_id) : [];
        const othersOpen = cycleOrders.some((order) => order.plan_order_id !== day?.plan_order_id && order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION);
        const isLastDay = !!day && day.cycle_day >= lastDay;
        const closesCycle = inAdministration && !othersOpen && (isLastDay || cycleOrders.some((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED && order.cycle_day >= lastDay));
        const closedCycleCount = cycles.filter((cycle) => chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)).length;
        const otherDaysOpen = orders.some((order) => order.plan_order_id !== day?.plan_order_id && order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION);
        const closesCourse = closesCycle && !otherDaysOpen && closedCycleCount + 1 >= plan.planned_cycles;
        const dayCycle = day ? cycles.find((cycle) => cycle.chemotherapy_cycle_id === day.chemotherapy_cycle_id) ?? null : null;
        // The cycle being treated: the shown day's while it is open, else
        // the next one still to be treated.
        const currentCycle = dayCycle && !chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(dayCycle.cycle_status)
            ? dayCycle
            : cycles.find((cycle) => !chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)) ?? null;
        const currentCycleOrders = currentCycle
            ? orders.filter((order) => order.chemotherapy_cycle_id === currentCycle.chemotherapy_cycle_id)
            : [];
        const completedDays = currentCycleOrders.filter((order) => order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED);
        const lastCompletedDay = Math.max(0, ...completedDays.map((order) => order.cycle_day));
        const openDay = day && currentCycle && day.chemotherapy_cycle_id === currentCycle.chemotherapy_cycle_id && day.order_status !== chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED
            ? day.cycle_day
            : null;
        const currentDay = openDay
            ?? medicationDays.find((medicationDay) => medicationDay > lastCompletedDay)
            ?? medicationDays[medicationDays.length - 1]
            ?? 1;
        const successor = currentCycle
            ? cycles.find((cycle) => cycle.cycle_number === currentCycle.cycle_number + 1) ?? null
            : null;
        const started = currentCycleOrders.some((order) => order.order_status !== chemotherapy_constants_1.PLAN_ORDER_STATUS.ORDERED);
        const interval = currentCycle?.cycle_interval_days ?? plan.cycle_interval_days ?? 0;
        // An upcoming cycle shows when it is due; a running one when the next is.
        const nextCycleDate = !currentCycle || !planOpen
            ? null
            : !started
                ? currentCycle.next_cycle_date ?? currentCycle.rescheduled_date ?? currentCycle.planned_date
                : successor
                    ? successor.next_cycle_date
                        ?? (currentCycle.actual_date && interval > 0 ? addDays(currentCycle.actual_date, interval) : null)
                        ?? successor.rescheduled_date
                        ?? successor.planned_date
                    : null;
        const protocolName = plan.chemotherapy_regimen_protocol?.regimen_name ?? plan.protocol_name ?? plan.regimen_name;
        const administeredBy = [...new Set(items
                .filter((item) => item.status === chemotherapy_constants_1.ADMINISTRATION_STATUS.GIVEN && item.administered_by_name)
                .map((item) => item.administered_by_name))];
        return {
            today,
            plan: {
                chemotherapy_plan_id: plan.chemotherapy_plan_id,
                regimen_name: plan.regimen_name,
                protocol_name: protocolName,
                treatment_status: plan.treatment_status,
                planned_cycles: plan.planned_cycles,
                completed_cycles: plan.completed_cycles ?? 0,
                cycle_interval_days: plan.cycle_interval_days,
                doctor_name: personName(plan.employees)
            },
            medication_days: medicationDays,
            day: day
                ? {
                    plan_order_id: day.plan_order_id,
                    chemotherapy_cycle_id: day.chemotherapy_cycle_id,
                    cycle_number: day.cycle_number,
                    cycle_day: day.cycle_day,
                    order_status: day.order_status,
                    cycle_status: dayCycle?.cycle_status ?? null,
                    physician_approved: dayCycle?.physician_approved ?? false,
                    treatment_date: treatmentDate,
                    completed_at: day.completed_at,
                    chemo_instructions: day.chemo_instructions,
                    additional_notes: day.additional_notes,
                    is_last_day: isLastDay,
                    closes_cycle: closesCycle,
                    closes_course: closesCourse,
                    can_update: inAdministration && planOpen && !cycleClosed(day.chemotherapy_cycle_id),
                    can_complete: inAdministration && summary.total > 0 && summary.pending === 0,
                    treatment_status: treatmentStatus,
                    administered_by: administeredBy,
                    summary,
                    items
                }
                : null,
            pending_alert: inAdministration && summary.pending > 0 && treatmentDate && today >= treatmentDate
                ? { level: today === treatmentDate ? "TODAY" : "OVERDUE", pending: summary.pending, treatment_date: treatmentDate }
                : null,
            cycle_days: (day ? cycleOrders : currentCycleOrders).map((order) => ({
                plan_order_id: order.plan_order_id,
                cycle_number: order.cycle_number,
                cycle_day: order.cycle_day,
                order_status: order.order_status
            })),
            current_cycle: currentCycle
                ? {
                    chemotherapy_cycle_id: currentCycle.chemotherapy_cycle_id,
                    cycle_number: currentCycle.cycle_number,
                    cycle_status: currentCycle.cycle_status,
                    current_day: currentDay,
                    completed_days: completedDays.length,
                    total_days: medicationDays.length,
                    started,
                    next_cycle_number: started ? successor?.cycle_number ?? null : currentCycle.cycle_number,
                    next_cycle_date: dateOnly(nextCycleDate)
                }
                : null,
            previous_cycles: cycles
                .filter((cycle) => chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status))
                .sort((a, b) => b.cycle_number - a.cycle_number)
                .map((cycle) => ({
                chemotherapy_cycle_id: cycle.chemotherapy_cycle_id,
                cycle_number: cycle.cycle_number,
                cycle_status: cycle.cycle_status,
                completion_date: cycle.completion_date ? dateOfInTz(cycle.completion_date, branchTz) : dateOnly(cycle.actual_date),
                protocol_name: protocolName
            })),
            post_medications: dischargeItems.map((item) => ({
                chemotherapy_plan_item_id: item.chemotherapy_plan_item_id,
                drug_name: item.medicine_master?.medicine_name || item.medicine_master?.generic_name || item.drug_name || "Unnamed drug",
                brand_name: item.medicine_master?.brand_name ?? null,
                protocol_dose: toNumber(item.protocol_dose),
                protocol_dose_unit: item.protocol_dose_unit,
                administration_route: item.administration_route,
                frequency: item.frequency,
                duration: item.duration,
                remarks: item.remarks
            }))
        };
    }
    // One medicine's status on a day that is being administered. Statuses
    // stay correctable (back to PENDING too) until the day is completed.
    async updateAdministrationStatus(administrationId, dto, actingUserId, actingEmployeeId) {
        const status = String(dto.status ?? "").trim().toUpperCase();
        if (!chemotherapy_constants_1.ADMINISTRATION_STATUSES.includes(status)) {
            throw new Error(`status must be one of: ${chemotherapy_constants_1.ADMINISTRATION_STATUSES.join(", ")}`);
        }
        const needsReason = chemotherapy_constants_1.ADMINISTRATION_REASON_REQUIRED.includes(status);
        const reason = dto.reason?.trim() || null;
        const remarks = dto.remarks?.trim() || null;
        if (needsReason && !reason) {
            throw new Error(`A reason is required to mark a medicine ${status.toLowerCase()}`);
        }
        const existing = await this.repository.findAdministrationById(prisma_1.default, administrationId);
        if (!existing || existing.active_status !== 1) {
            throw new Error("Administration record not found");
        }
        if (!existing.chemotherapy_plan_order) {
            throw new Error("This administration record is not part of a cycle day's administration sheet");
        }
        const planId = existing.chemotherapy_plan_order.chemotherapy_plan_id;
        const { cycle_number: cycleNumber, cycle_day: cycleDay } = existing.chemotherapy_plan_order;
        const label = `Cycle ${cycleNumber} / Day ${cycleDay}`;
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            // Re-read under the plan lock: the day may have been completed meanwhile.
            const row = await this.repository.findAdministrationById(tx, administrationId);
            const order = row?.chemotherapy_plan_order;
            if (!row || !order) {
                throw new Error("Administration record not found");
            }
            if (order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED) {
                throw new Error(`${label} is already completed - its administration record is locked`);
            }
            if (order.order_status !== chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION) {
                throw new Error(`${label} has not been sent for administration yet`);
            }
            const plan = await this.repository.findPlanForUpdate(tx, planId);
            if (!plan || chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(plan.treatment_status)) {
                throw new Error(`This chemotherapy course is already ${plan?.treatment_status ?? "closed"}`);
            }
            const cycle = await this.repository.findCycleForUpdate(tx, order.chemotherapy_cycle_id);
            if (!cycle || chemotherapy_constants_1.CYCLE_TERMINAL_STATUSES.includes(cycle.cycle_status)) {
                throw new Error(`Cycle ${cycleNumber} is already ${cycle?.cycle_status ?? "closed"}`);
            }
            const item = await this.repository.findPlanItemById(row.chemotherapy_plan_item_id);
            const given = status === chemotherapy_constants_1.ADMINISTRATION_STATUS.GIVEN;
            await this.repository.updateAdministration(tx, administrationId, {
                administration_status: status,
                status_reason: needsReason ? reason : null,
                remarks: needsReason ? remarks : null,
                administered_by: given ? actingEmployeeId : null,
                administration_end_time: given ? new Date() : null,
                administered_dose: given ? (item?.calculated_dose ?? item?.protocol_dose ?? null) : null,
                administered_dose_unit: given ? (item?.calculated_dose_unit ?? item?.protocol_dose_unit ?? null) : null,
                infusion_completed: given,
                updated_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_administration",
                entity_id: administrationId,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                patient_id: plan.patient_id,
                branch_id: plan.branch_id,
                change_summary: (0, audit_service_1.summarizeStatusChange)(row.administration_status ?? chemotherapy_constants_1.ADMINISTRATION_STATUS.PENDING, status, reason)
            });
        }, { timeout: 30000 });
        return this.getAdministrationSheet(planId, { cycle_number: cycleNumber, cycle_day: cycleDay });
    }
    // Completes a cycle day once none of its medicines is PENDING: the order
    // becomes COMPLETED, the cycle closes when this settles its last
    // medication day, and the course when that was its last open cycle.
    // Repeating it for a completed day changes nothing.
    async completeAdministrationDay(planId, cycleNumber, cycleDay, actingUserId) {
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, planId);
        if (!plan) {
            throw new Error("Chemotherapy plan not found");
        }
        const lastDay = await this.lastMedicationDay(plan);
        const label = `Cycle ${cycleNumber} / Day ${cycleDay}`;
        const outcome = await prisma_1.default.$transaction(async (tx) => {
            await this.repository.lockPlan(tx, planId);
            const lockedPlan = await this.repository.findPlanForUpdate(tx, planId);
            const order = await this.repository.findPlanOrder(tx, planId, cycleNumber, cycleDay);
            if (!lockedPlan || !order) {
                throw new Error(`No order has been saved for ${label}`);
            }
            const result = { day_completed: false, cycle_completed: false, plan_completed: false };
            if (order.order_status === chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED) {
                return result;
            }
            if (order.order_status !== chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION) {
                throw new Error(`${label} has not been sent for administration yet - submit its consultation first`);
            }
            if (chemotherapy_constants_1.PLAN_TERMINAL_STATUSES.includes(lockedPlan.treatment_status)) {
                throw new Error(`This chemotherapy course is already ${lockedPlan.treatment_status}`);
            }
            const pending = await this.repository.countPendingAdministrations(tx, order.plan_order_id);
            if (pending > 0) {
                throw new Error(`${pending} medicine${pending === 1 ? " is" : "s are"} still pending - mark each as Given, Skipped or Cancelled first`);
            }
            const now = new Date();
            await this.repository.updatePlanOrder(tx, order.plan_order_id, {
                order_status: chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED,
                completed_at: now
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_plan_order",
                entity_id: order.plan_order_id,
                action: audit_types_1.AUDIT_ACTION.STATUS_CHANGE,
                performed_by: actingUserId,
                patient_id: lockedPlan.patient_id,
                branch_id: lockedPlan.branch_id,
                change_summary: (0, audit_service_1.summarizeStatusChange)(chemotherapy_constants_1.PLAN_ORDER_STATUS.IN_ADMINISTRATION, chemotherapy_constants_1.PLAN_ORDER_STATUS.COMPLETED, `${label} administration completed`)
            });
            result.day_completed = true;
            result.cycle_completed = await this.closeCycleIfDone(tx, lockedPlan, order.chemotherapy_cycle_id, lastDay, actingUserId, now);
            const recount = await this.recountPlanCycles(tx, planId, actingUserId);
            result.plan_completed = recount.planCompleted;
            return result;
        }, { timeout: 30000 });
        return { ...outcome, sheet: await this.getAdministrationSheet(planId) };
    }
    // ---------------------------------------------------------------
    // Vitals / adverse events / lab reviews / followups - append-only,
    // no cycle-status gating (they can legitimately be recorded before,
    // during, or after a cycle - e.g. a follow-up visit happens well after
    // the cycle that prompted it is COMPLETED).
    // ---------------------------------------------------------------
    // Looks up the owning plan's patient_id/branch_id for audit context -
    // lighter than this.getCycle() (which eagerly loads every nested
    // administration/vitals/adverse-event/etc array we don't need here).
    async getCyclePlanContext(cycleId) {
        const cycle = await this.repository.findCycleForUpdate(prisma_1.default, cycleId);
        if (!cycle) {
            throw new Error("Chemotherapy cycle not found");
        }
        const plan = await this.repository.findPlanForUpdate(prisma_1.default, cycle.chemotherapy_plan_id);
        return { cycle, plan };
    }
    async recordVitals(cycleId, dto, actingUserId) {
        const { plan } = await this.getCyclePlanContext(cycleId);
        return prisma_1.default.$transaction(async (tx) => {
            const id = await this.repository.generateVitalsId(tx);
            const created = await this.repository.createVitals(tx, {
                vital_id: id,
                chemotherapy_cycle_id: cycleId,
                vital_stage: dto.vital_stage ?? null,
                blood_pressure_systolic: dto.blood_pressure_systolic ?? null,
                blood_pressure_diastolic: dto.blood_pressure_diastolic ?? null,
                pulse_rate: dto.pulse_rate ?? null,
                respiratory_rate: dto.respiratory_rate ?? null,
                body_temperature: dto.body_temperature ?? null,
                spo2: dto.spo2 ?? null,
                height: dto.height ?? null,
                weight: dto.weight ?? null,
                body_surface_area: dto.body_surface_area ?? null,
                bmi: dto.bmi ?? null,
                pain_score: dto.pain_score ?? null,
                pain_location: dto.pain_location ?? null,
                blood_sugar: dto.blood_sugar ?? null,
                oxygen_support: dto.oxygen_support ?? false,
                oxygen_flow_rate: dto.oxygen_flow_rate ?? null,
                consciousness_level: dto.consciousness_level ?? null,
                hydration_status: dto.hydration_status ?? null,
                // recorded_by FKs to employees.employee_id, not user_table.user_id -
                // actingUserId (the JWT subject) is the wrong ID space, so this is
                // left null unless the caller names a real employee_id.
                recorded_by: dto.recorded_by ?? null,
                remarks: dto.remarks ?? null,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_vitals",
                entity_id: id,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ chemotherapy_cycle_id: cycleId, vital_stage: dto.vital_stage ?? null })
            });
            return created;
        });
    }
    async listVitals(cycleId) {
        await this.getCycle(cycleId);
        return this.repository.listVitalsForCycle(cycleId);
    }
    async recordAdverseEvent(cycleId, dto, actingUserId, actingEmployeeId = null) {
        const { plan } = await this.getCyclePlanContext(cycleId);
        if (!dto.adverse_event_name?.trim()) {
            throw new Error("adverse_event_name is required");
        }
        // The cycle day the event belongs to must be a day of this cycle;
        // its day number comes from the order itself.
        let cycleDay = null;
        if (dto.plan_order_id) {
            const order = await this.repository.findPlanOrderById(prisma_1.default, dto.plan_order_id);
            if (!order || order.chemotherapy_cycle_id !== cycleId) {
                throw new Error("Cycle day order not found");
            }
            cycleDay = order.cycle_day;
        }
        const eventDate = dto.event_date ? new Date(dto.event_date) : new Date();
        const resolutionDate = dto.resolution_date ? new Date(dto.resolution_date) : null;
        if (resolutionDate && resolutionDate.toISOString().slice(0, 10) < eventDate.toISOString().slice(0, 10)) {
            throw new Error("resolution_date cannot be before the event date");
        }
        return prisma_1.default.$transaction(async (tx) => {
            const id = await this.repository.generateAdverseEventId(tx);
            const created = await this.repository.createAdverseEvent(tx, {
                adverse_event_id: id,
                chemotherapy_cycle_id: cycleId,
                plan_order_id: dto.plan_order_id ?? null,
                cycle_day: cycleDay,
                event_date: eventDate,
                adverse_event_name: dto.adverse_event_name,
                adverse_event_category: dto.adverse_event_category ?? null,
                nausea: dto.nausea ?? false,
                vomiting: dto.vomiting ?? false,
                diarrhea: dto.diarrhea ?? false,
                constipation: dto.constipation ?? false,
                mucositis: dto.mucositis ?? false,
                fever: dto.fever ?? false,
                fatigue: dto.fatigue ?? false,
                neuropathy: dto.neuropathy ?? false,
                alopecia: dto.alopecia ?? false,
                skin_rash: dto.skin_rash ?? false,
                anemia: dto.anemia ?? false,
                neutropenia: dto.neutropenia ?? false,
                thrombocytopenia: dto.thrombocytopenia ?? false,
                infection: dto.infection ?? false,
                bleeding: dto.bleeding ?? false,
                pain: dto.pain ?? false,
                reaction_grade: dto.reaction_grade ?? null,
                ctcae_grade: dto.ctcae_grade ?? null,
                severity: dto.severity ?? null,
                reaction_description: dto.reaction_description ?? null,
                treatment_interrupted: dto.treatment_interrupted ?? false,
                treatment_stopped: dto.treatment_stopped ?? false,
                hospitalization_required: dto.hospitalization_required ?? false,
                icu_required: dto.icu_required ?? false,
                emergency_medication_given: dto.emergency_medication_given ?? false,
                medication_given: dto.medication_given ?? null,
                dose_modified: dto.dose_modified ?? false,
                dose_reduced: dto.dose_reduced ?? false,
                reduction_percentage: dto.reduction_percentage ?? null,
                dose_delayed: dto.dose_delayed ?? false,
                delay_days: dto.delay_days ?? null,
                doctor_action: dto.doctor_action ?? null,
                nursing_action: dto.nursing_action ?? null,
                // Defaults: the plan's treating doctor, and the signed-in
                // employee as the reporter (both FK employees.employee_id -
                // see recordVitals' note on actingUserId).
                physician_id: dto.physician_id ?? plan?.employee_id ?? null,
                reported_by: dto.reported_by ?? actingEmployeeId ?? null,
                resolved: dto.resolved ?? false,
                resolution_date: resolutionDate,
                remarks: dto.remarks ?? null,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_adverse_event",
                entity_id: id,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ chemotherapy_cycle_id: cycleId, cycle_day: cycleDay, adverse_event_name: dto.adverse_event_name, ctcae_grade: dto.ctcae_grade ?? null })
            });
            return created;
        });
    }
    async listAdverseEvents(cycleId) {
        await this.getCycle(cycleId);
        return this.repository.listAdverseEventsForCycle(cycleId);
    }
    // An active adverse event and its plan (for audit context).
    async getActiveAdverseEvent(adverseEventId) {
        const event = await this.repository.findAdverseEventById(adverseEventId);
        if (!event || event.active_status !== 1) {
            throw new Error("Adverse event not found");
        }
        const { plan } = await this.getCyclePlanContext(event.chemotherapy_cycle_id);
        return { event, plan };
    }
    // Edits a recorded adverse event (e.g. marking an ongoing event
    // resolved). Only the fields sent are changed; the cycle day and the
    // linked physician / reporter stay as recorded.
    async updateAdverseEvent(adverseEventId, dto, actingUserId) {
        const { event, plan } = await this.getActiveAdverseEvent(adverseEventId);
        const changes = {};
        if (dto.adverse_event_name !== undefined) {
            const name = (dto.adverse_event_name ?? "").trim();
            if (!name) {
                throw new Error("adverse_event_name cannot be blank");
            }
            changes.adverse_event_name = name;
        }
        for (const field of ADVERSE_EVENT_TEXT_FIELDS) {
            if (dto[field] !== undefined)
                changes[field] = dto[field] ?? null;
        }
        for (const field of ADVERSE_EVENT_BOOLEAN_FIELDS) {
            if (dto[field] !== undefined)
                changes[field] = dto[field] ?? false;
        }
        if (dto.reduction_percentage !== undefined)
            changes.reduction_percentage = dto.reduction_percentage ?? null;
        if (dto.delay_days !== undefined)
            changes.delay_days = dto.delay_days ?? null;
        if (dto.event_date)
            changes.event_date = new Date(dto.event_date);
        if (dto.resolution_date !== undefined) {
            changes.resolution_date = dto.resolution_date ? new Date(dto.resolution_date) : null;
        }
        // An event that is not resolved has no resolution date.
        const resolved = changes.resolved ?? event.resolved;
        if (!resolved && (changes.resolution_date ?? event.resolution_date)) {
            changes.resolution_date = null;
        }
        const eventDate = changes.event_date ?? event.event_date;
        const resolutionDate = changes.resolution_date !== undefined ? changes.resolution_date : event.resolution_date;
        if (resolutionDate && resolutionDate.toISOString().slice(0, 10) < eventDate.toISOString().slice(0, 10)) {
            throw new Error("resolution_date cannot be before the event date");
        }
        const summary = (0, audit_service_1.diffFields)(event, changes);
        if (summary === "{}") {
            return event;
        }
        return prisma_1.default.$transaction(async (tx) => {
            const updated = await this.repository.updateAdverseEvent(tx, adverseEventId, {
                ...changes,
                updated_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_adverse_event",
                entity_id: adverseEventId,
                action: audit_types_1.AUDIT_ACTION.UPDATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: summary
            });
            return updated;
        });
    }
    // Removes an adverse event entered in error (soft delete, with the
    // reason kept in the audit log).
    async removeAdverseEvent(adverseEventId, reason, actingUserId) {
        const { event, plan } = await this.getActiveAdverseEvent(adverseEventId);
        await prisma_1.default.$transaction(async (tx) => {
            await this.repository.deactivateAdverseEvent(tx, adverseEventId, actingUserId);
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_adverse_event",
                entity_id: adverseEventId,
                action: audit_types_1.AUDIT_ACTION.DEACTIVATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({
                    adverse_event_name: event.adverse_event_name,
                    cycle_day: event.cycle_day,
                    reason: reason.trim()
                })
            });
        });
        return { adverse_event_id: adverseEventId };
    }
    async recordLabReview(cycleId, dto, actingUserId) {
        const { plan } = await this.getCyclePlanContext(cycleId);
        return prisma_1.default.$transaction(async (tx) => {
            const id = await this.repository.generateLabReviewId(tx);
            const created = await this.repository.createLabReview(tx, {
                lab_review_id: id,
                chemotherapy_cycle_id: cycleId,
                hemoglobin: dto.hemoglobin ?? null,
                rbc: dto.rbc ?? null,
                wbc: dto.wbc ?? null,
                platelet_count: dto.platelet_count ?? null,
                neutrophil_count: dto.neutrophil_count ?? null,
                anc: dto.anc ?? null,
                creatinine: dto.creatinine ?? null,
                creatinine_clearance: dto.creatinine_clearance ?? null,
                blood_urea: dto.blood_urea ?? null,
                sgot_ast: dto.sgot_ast ?? null,
                sgpt_alt: dto.sgpt_alt ?? null,
                bilirubin: dto.bilirubin ?? null,
                alkaline_phosphatase: dto.alkaline_phosphatase ?? null,
                albumin: dto.albumin ?? null,
                sodium: dto.sodium ?? null,
                potassium: dto.potassium ?? null,
                calcium: dto.calcium ?? null,
                magnesium: dto.magnesium ?? null,
                chloride: dto.chloride ?? null,
                phosphorus: dto.phosphorus ?? null,
                uric_acid: dto.uric_acid ?? null,
                coagulation_profile: dto.coagulation_profile ?? null,
                urine_test_result: dto.urine_test_result ?? null,
                pregnancy_test: dto.pregnancy_test ?? null,
                cbc_normal: dto.cbc_normal ?? true,
                renal_function_ok: dto.renal_function_ok ?? true,
                liver_function_ok: dto.liver_function_ok ?? true,
                chemotherapy_fit: dto.chemotherapy_fit ?? true,
                // reviewed_by FKs to employees.employee_id - see recordVitals' note.
                reviewed_by: dto.reviewed_by ?? null,
                review_notes: dto.review_notes ?? null,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_lab_review",
                entity_id: id,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ chemotherapy_cycle_id: cycleId, chemotherapy_fit: dto.chemotherapy_fit ?? true })
            });
            return created;
        });
    }
    async listLabReviews(cycleId) {
        await this.getCycle(cycleId);
        return this.repository.listLabReviewsForCycle(cycleId);
    }
    async recordFollowup(cycleId, dto, actingUserId) {
        const { plan } = await this.getCyclePlanContext(cycleId);
        if (!dto.followup_date) {
            throw new Error("followup_date is required");
        }
        return prisma_1.default.$transaction(async (tx) => {
            const id = await this.repository.generateFollowupId(tx);
            const created = await this.repository.createFollowup(tx, {
                followup_id: id,
                chemotherapy_cycle_id: cycleId,
                followup_date: new Date(dto.followup_date),
                next_followup_date: dto.next_followup_date ? new Date(dto.next_followup_date) : null,
                treatment_response: dto.treatment_response ?? null,
                recist_response: dto.recist_response ?? null,
                disease_progression: dto.disease_progression ?? false,
                progression_date: dto.progression_date ? new Date(dto.progression_date) : null,
                progression_details: dto.progression_details ?? null,
                remission_status: dto.remission_status ?? null,
                recurrence: dto.recurrence ?? false,
                recurrence_date: dto.recurrence_date ? new Date(dto.recurrence_date) : null,
                recurrence_site: dto.recurrence_site ?? null,
                metastasis: dto.metastasis ?? false,
                metastasis_site: dto.metastasis_site ?? null,
                survival_status: dto.survival_status ?? null,
                performance_status: dto.performance_status ?? null,
                ongoing_symptoms: dto.ongoing_symptoms ?? null,
                late_toxicity: dto.late_toxicity ?? null,
                supportive_care: dto.supportive_care ?? null,
                followup_notes: dto.followup_notes ?? null,
                physician_assessment: dto.physician_assessment ?? null,
                physician_id: dto.physician_id ?? null,
                created_by: actingUserId
            });
            await (0, audit_service_1.logAudit)(tx, {
                entity_type: "chemotherapy_followup",
                entity_id: id,
                action: audit_types_1.AUDIT_ACTION.CREATE,
                performed_by: actingUserId,
                patient_id: plan?.patient_id,
                branch_id: plan?.branch_id,
                change_summary: (0, audit_service_1.summarizeCreate)({ chemotherapy_cycle_id: cycleId, treatment_response: dto.treatment_response ?? null, recist_response: dto.recist_response ?? null })
            });
            return created;
        });
    }
    async listFollowups(cycleId) {
        await this.getCycle(cycleId);
        return this.repository.listFollowupsForCycle(cycleId);
    }
    async listSupportiveMedicines() {
        return this.repository.listSupportiveMedicines();
    }
}
exports.ChemotherapyService = ChemotherapyService;
