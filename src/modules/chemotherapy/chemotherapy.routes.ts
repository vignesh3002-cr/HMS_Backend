import { Router } from "express";
import multer from "multer";
import { ChemotherapyController } from "./chemotherapy.controller";
import { authenticate } from "../auth/auth.middleware";
import { authorize, authorizeAny } from "../../middleware/authorize";
import {
    previewPlanValidation,
    createPlanValidation,
    updatePlanValidation,
    planStatusValidation,
    listPlansValidation,
    addPlanItemValidation,
    updatePlanItemValidation,
    addPlanDischargeMedicineValidation,
    updatePlanDischargeMedicineValidation,
    planDischargeParamValidation,
    planDischargeItemParamValidation,
    planHydrationValidation,
    replacePlanItemsValidation,
    planOrderParamValidation,
    savePlanOrderValidation,
    medicineInvestigationsValidation,
    importMedicineInvestigationsValidation,
    planInvestigationStatusValidation,
    completePlanOrdersValidation,
    createCycleValidation,
    cycleStatusValidation,
    updateCycleValidation,
    recordAdministrationValidation,
    recordVitalsValidation,
    recordAdverseEventValidation,
    updateAdverseEventValidation,
    removeAdverseEventValidation,
    recordLabReviewValidation,
    recordFollowupValidation,
    cycleIdParamValidation,
    planIdParamValidation,
    savePlanConsentValidation,
    listRegimenProtocolsValidation,
    getRegimenProtocolValidation,
    createRegimenProtocolValidation,
    updateRegimenProtocolValidation,
    addRegimenProtocolItemValidation,
    updateRegimenProtocolItemValidation,
    addDischargeInstructionValidation,
    updateDischargeInstructionValidation,
    removeDischargeInstructionValidation,
    personalizeRegimenProtocolValidation,
    updatePersonalizedProtocolValidation,
    addPersonalizedProtocolItemValidation,
    updatePersonalizedProtocolItemValidation,
    removePersonalizedProtocolItemValidation,
    addPersonalizedProtocolDayValidation,
    updatePersonalizedProtocolDayValidation,
    removePersonalizedProtocolDayValidation,
    addPersonalizedProtocolDilutionValidation,
    updatePersonalizedProtocolDilutionValidation,
    removePersonalizedProtocolDilutionValidation,
    createPersonalizedProtocolVersionValidation,
    administrationSheetValidation,
    administrationStatusValidation,
    completeAdministrationDayValidation
} from "./chemotherapy.validation";

const router = Router();
const controller = new ChemotherapyController();

// Memory storage for Excel file uploads (kept in memory, streamed to Prisma).
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
    fileFilter: (_req, file, cb) => {
        const allowed = [
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
            "application/vnd.ms-excel", // .xls
        ];
        cb(null, allowed.includes(file.mimetype));
    },
});

// ---------------- Regimen protocols ----------------
// Registered before "/plans/:planId" etc. so "/regimen-protocols" and its
// sub-paths are never swallowed by a param route (same trap documented in
// branch.routes.ts / appointment.routes.ts).


router.get(
    "/regimen-protocols",
    authenticate,
    authorize("chemo.protocol.read"),
    listRegimenProtocolsValidation,
    controller.listRegimenProtocols.bind(controller)
);

router.get(
    "/regimen-protocols/performance",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.getProtocolPerformance.bind(controller)
);

// ---------------- Personalized regimen protocols ----------------
// CRITICAL: all of these MUST be registered before "/regimen-protocols/:protocolId"
// (and the ":protocolId" PUT) below - otherwise "personalized" would be captured
// by the ":protocolId" param and these routes would 404/mis-route.

router.get(
    "/regimen-protocols/personalized",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.listPersonalizedProtocols.bind(controller)
);

router.get(
    "/regimen-protocols/personalized/:protocolId",
    authenticate,
    authorize("chemo.protocol.read"),
    getRegimenProtocolValidation,
    controller.getPersonalizedProtocol.bind(controller)
);

router.post(
    "/regimen-protocols/:protocolId/personalize",
    authenticate,
    authorize("chemo.protocol.manage"),
    personalizeRegimenProtocolValidation,
    controller.personalizeProtocol.bind(controller)
);

router.put(
    "/regimen-protocols/personalized/:protocolId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updatePersonalizedProtocolValidation,
    controller.updatePersonalizedProtocol.bind(controller)
);

router.post(
    "/regimen-protocols/personalized/:protocolId/items",
    authenticate,
    authorize("chemo.protocol.manage"),
    addPersonalizedProtocolItemValidation,
    controller.addPersonalizedProtocolItem.bind(controller)
);

router.put(
    "/regimen-protocols/personalized/:protocolId/items/:protocolItemId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updatePersonalizedProtocolItemValidation,
    controller.updatePersonalizedProtocolItem.bind(controller)
);

router.delete(
    "/regimen-protocols/personalized/:protocolId/items/:protocolItemId",
    authenticate,
    authorize("chemo.protocol.manage"),
    removePersonalizedProtocolItemValidation,
    controller.removePersonalizedProtocolItem.bind(controller)
);

router.post(
    "/regimen-protocols/personalized/:protocolId/days",
    authenticate,
    authorize("chemo.protocol.manage"),
    addPersonalizedProtocolDayValidation,
    controller.addPersonalizedProtocolDay.bind(controller)
);

router.put(
    "/regimen-protocols/personalized/:protocolId/days/:protocolDayId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updatePersonalizedProtocolDayValidation,
    controller.updatePersonalizedProtocolDay.bind(controller)
);

router.delete(
    "/regimen-protocols/personalized/:protocolId/days/:protocolDayId",
    authenticate,
    authorize("chemo.protocol.manage"),
    removePersonalizedProtocolDayValidation,
    controller.removePersonalizedProtocolDay.bind(controller)
);

router.post(
    "/regimen-protocols/personalized/:protocolId/items/:protocolItemId/dilutions",
    authenticate,
    authorize("chemo.protocol.manage"),
    addPersonalizedProtocolDilutionValidation,
    controller.addPersonalizedProtocolDilution.bind(controller)
);

router.put(
    "/regimen-protocols/personalized/:protocolId/items/:protocolItemId/dilutions/:protocolDilutionId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updatePersonalizedProtocolDilutionValidation,
    controller.updatePersonalizedProtocolDilution.bind(controller)
);

router.delete(
    "/regimen-protocols/personalized/:protocolId/items/:protocolItemId/dilutions/:protocolDilutionId",
    authenticate,
    authorize("chemo.protocol.manage"),
    removePersonalizedProtocolDilutionValidation,
    controller.removePersonalizedProtocolDilution.bind(controller)
);

router.post(
    "/regimen-protocols/personalized/:protocolId/activate",
    authenticate,
    authorize("chemo.protocol.manage"),
    getRegimenProtocolValidation,
    controller.activatePersonalizedProtocol.bind(controller)
);

router.post(
    "/regimen-protocols/personalized/:protocolId/version",
    authenticate,
    authorize("chemo.protocol.manage"),
    createPersonalizedProtocolVersionValidation,
    controller.createPersonalizedProtocolVersion.bind(controller)
);

router.get(
    "/regimen-protocols/:protocolId/discharge-medicines",
    authenticate,
    authorize("chemo.protocol.read"),
    getRegimenProtocolValidation,
    controller.getDischargeMedicinesForProtocol.bind(controller)
);

// Read-only: anyone who can see a plan (e.g. the nurse administering it)
// can view the protocol it was built from.
router.get(
    "/regimen-protocols/:protocolId",
    authenticate,
    authorizeAny("chemo.protocol.read", "chemo.plan.read"),
    getRegimenProtocolValidation,
    controller.getRegimenProtocol.bind(controller)
);

router.get(
    "/regimen-protocols/:protocolId/discharge-medicines",
    authenticate,
    authorize("chemo.protocol.read"),
    getRegimenProtocolValidation,
    controller.getDischargeMedicinesForProtocol.bind(controller)
);

router.get(
    "/medicines",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.listAllActiveMedicines.bind(controller)
);

router.get(
    "/medicines/dilution-medicines",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.listDilutionMedicines.bind(controller)
);

router.get(
    "/medicines/by-cancer-subtype",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.getMedicinesByCancerTypeAndSubtype.bind(controller)
);

router.get(
    "/medicines/by-role",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.listMedicinesByDrugRole.bind(controller)
);

router.get(
    "/medicine-investigations",
    authenticate,
    authorizeAny("chemo.plan.read", "chemo.plan.update"),
    medicineInvestigationsValidation,
    controller.getMedicineInvestigations.bind(controller)
);

router.post(
    "/medicine-investigations/import",
    authenticate,
    authorize("chemo.protocol.manage"),
    importMedicineInvestigationsValidation,
    upload.single("file"),
    controller.importMedicineInvestigations.bind(controller)
);

router.get(
    "/protocol-field-options",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.getProtocolFieldOptions.bind(controller)
);

router.get(
    "/forms-and-brands",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.getGenericFormsAndBrands.bind(controller)
);

router.get(
    "/treatment-intents",
    authenticate,
    authorize("chemo.protocol.read"),
    controller.listTreatmentIntents.bind(controller)
);

router.post(
    "/medicines/catalog-generic",
    authenticate,
    authorize("chemo.protocol.manage"),
    controller.catalogMedicineGeneric.bind(controller)
);

router.patch(
    "/medicines/:medicineId/generic",
    authenticate,
    authorize("chemo.protocol.manage"),
    controller.catalogMedicineGeneric.bind(controller)
);

router.post(
    "/regimen-protocols",
    authenticate,
    authorize("chemo.protocol.manage"),
    createRegimenProtocolValidation,
    controller.createRegimenProtocol.bind(controller)
);

router.put(
    "/regimen-protocols/:protocolId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updateRegimenProtocolValidation,
    controller.updateRegimenProtocol.bind(controller)
);

router.post(
    "/regimen-protocols/:protocolId/items",
    authenticate,
    authorize("chemo.protocol.manage"),
    addRegimenProtocolItemValidation,
    controller.addRegimenProtocolItem.bind(controller)
);

router.put(
    "/regimen-protocols/:protocolId/items/:protocolItemId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updateRegimenProtocolItemValidation,
    controller.updateRegimenProtocolItem.bind(controller)
);

router.delete(
    "/regimen-protocols/:protocolId/items/:protocolItemId",
    authenticate,
    authorize("chemo.protocol.manage"),
    controller.removeRegimenProtocolItem.bind(controller)
);

router.post(
    "/regimen-protocols/:protocolId/discharge-instructions",
    authenticate,
    authorize("chemo.protocol.manage"),
    addDischargeInstructionValidation,
    controller.addDischargeInstruction.bind(controller)
);

router.put(
    "/regimen-protocols/:protocolId/discharge-instructions/:dischargeInstructionId",
    authenticate,
    authorize("chemo.protocol.manage"),
    updateDischargeInstructionValidation,
    controller.updateDischargeInstruction.bind(controller)
);

router.delete(
    "/regimen-protocols/:protocolId/discharge-instructions/:dischargeInstructionId",
    authenticate,
    authorize("chemo.protocol.manage"),
    removeDischargeInstructionValidation,
    controller.removeDischargeInstruction.bind(controller)
);

// ---------------- Plan ----------------

router.get(
    "/plans/preview",
    authenticate,
    authorize("chemo.plan.read"),
    previewPlanValidation,
    controller.previewPlan.bind(controller)
);

router.post(
    "/plans",
    authenticate,
    authorize("chemo.plan.create"),
    createPlanValidation,
    controller.createPlan.bind(controller)
);

router.get(
    "/plans",
    authenticate,
    authorize("chemo.plan.read"),
    listPlansValidation,
    controller.listPlans.bind(controller)
);

router.get(
    "/plans/latest-for-patient",
    authenticate,
    authorize("chemo.plan.read"),
    controller.getLatestPlanForPatient.bind(controller)
);

// A visit's pharmacy slips (?encounter_no=) for the Summary print.
router.get(
    "/pharmacy-slips",
    authenticate,
    authorize("chemo.plan.read"),
    controller.getPharmacySlips.bind(controller)
);

router.get(
    "/plans/:planId",
    authenticate,
    authorize("chemo.plan.read"),
    planIdParamValidation,
    controller.getPlan.bind(controller)
);

router.put(
    "/plans/:planId",
    authenticate,
    authorize("chemo.plan.update"),
    updatePlanValidation,
    controller.updatePlan.bind(controller)
);

// ---------------- Plan consent (e-signatures) ----------------

router.get(
    "/plans/:planId/consent",
    authenticate,
    authorize("chemo.plan.read"),
    planIdParamValidation,
    controller.getPlanConsent.bind(controller)
);

router.put(
    "/plans/:planId/consent",
    authenticate,
    authorize("chemo.plan.update"),
    savePlanConsentValidation,
    controller.savePlanConsent.bind(controller)
);

router.patch(
    "/plans/:planId/status",
    authenticate,
    authorize("chemo.plan.update"),
    planStatusValidation,
    controller.changePlanStatus.bind(controller)
);

// ---------------- Plan items ----------------

router.post(
    "/plans/:planId/items",
    authenticate,
    authorize("chemo.plan.update"),
    addPlanItemValidation,
    controller.addPlanItem.bind(controller)
);

router.put(
    "/plans/:planId/items",
    authenticate,
    authorize("chemo.plan.update"),
    replacePlanItemsValidation,
    controller.replacePlanItems.bind(controller)
);

router.put(
    "/plans/:planId/items/:planItemId",
    authenticate,
    authorize("chemo.plan.update"),
    updatePlanItemValidation,
    controller.updatePlanItem.bind(controller)
);

router.delete(
    "/plans/:planId/items/:planItemId",
    authenticate,
    authorize("chemo.plan.update"),
    controller.removePlanItem.bind(controller)
);

// ---------------- Plan discharge (take-home) medicines ----------------
// This patient's own rows. Mounted under /plans/:planId/discharge-medicines
// so they can never collide with the order routes above.

router.get(
    "/plans/:planId/discharge-medicines",
    authenticate,
    authorize("chemo.plan.read"),
    planDischargeParamValidation,
    controller.listPlanDischargeMedicines.bind(controller)
);

router.post(
    "/plans/:planId/discharge-medicines",
    authenticate,
    authorize("chemo.plan.update"),
    addPlanDischargeMedicineValidation,
    controller.addPlanDischargeMedicine.bind(controller)
);

router.put(
    "/plans/:planId/discharge-medicines/:planItemId",
    authenticate,
    authorize("chemo.plan.update"),
    updatePlanDischargeMedicineValidation,
    controller.updatePlanDischargeMedicine.bind(controller)
);

router.delete(
    "/plans/:planId/discharge-medicines/:planItemId",
    authenticate,
    authorize("chemo.plan.update"),
    planDischargeItemParamValidation,
    controller.removePlanDischargeMedicine.bind(controller)
);

// ---------------- Plan hydration ----------------

router.get(
    "/plans/:planId/hydration",
    authenticate,
    authorize("chemo.plan.read"),
    planIdParamValidation,
    controller.getPlanHydration.bind(controller)
);

router.put(
    "/plans/:planId/hydration",
    authenticate,
    authorize("chemo.plan.update"),
    planHydrationValidation,
    controller.replacePlanHydration.bind(controller)
);

// ---------------- Cycle day orders ----------------
// "complete" is registered before the ":cycleNumber/:cycleDay" routes.

router.post(
    "/plans/:planId/orders/complete",
    authenticate,
    authorizeAny("chemo.plan.update", "chemo.administration.record"),
    completePlanOrdersValidation,
    controller.completePlanOrders.bind(controller)
);

router.get(
    "/plans/:planId/orders",
    authenticate,
    authorize("chemo.plan.read"),
    planIdParamValidation,
    controller.listPlanOrders.bind(controller)
);

router.get(
    "/plans/:planId/orders/:cycleNumber/:cycleDay",
    authenticate,
    authorize("chemo.plan.read"),
    planOrderParamValidation,
    controller.getPlanOrder.bind(controller)
);

router.put(
    "/plans/:planId/orders/:cycleNumber/:cycleDay",
    authenticate,
    authorizeAny("chemo.plan.update", "chemo.administration.record"),
    savePlanOrderValidation,
    controller.savePlanOrder.bind(controller)
);

router.patch(
    "/plans/:planId/orders/:cycleNumber/:cycleDay/investigations/status",
    authenticate,
    authorizeAny("chemo.plan.update", "chemo.administration.record"),
    planInvestigationStatusValidation,
    controller.updatePlanInvestigationStatus.bind(controller)
);

// ---------------- Cycles ----------------

router.post(
    "/plans/:planId/cycles",
    authenticate,
    authorizeAny("chemo.cycle.manage", "chemo.administration.record"),
    createCycleValidation,
    controller.createCycle.bind(controller)
);

router.get(
    "/plans/:planId/cycles",
    authenticate,
    authorize("chemo.plan.read"),
    planIdParamValidation,
    controller.listCyclesForPlan.bind(controller)
);

router.get(
    "/cycles/:cycleId",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.getCycle.bind(controller)
);

router.put(
    "/cycles/:cycleId",
    authenticate,
    authorizeAny("chemo.cycle.manage", "chemo.administration.record"),
    updateCycleValidation,
    controller.updateCycle.bind(controller)
);

router.patch(
    "/cycles/:cycleId/status",
    authenticate,
    authorizeAny("chemo.cycle.manage", "chemo.administration.record"),
    cycleStatusValidation,
    controller.changeCycleStatus.bind(controller)
);

// ---------------- Administration ----------------

router.post(
    "/cycles/:cycleId/administration",
    authenticate,
    authorize("chemo.administration.record"),
    recordAdministrationValidation,
    controller.recordAdministration.bind(controller)
);

router.get(
    "/cycles/:cycleId/administration",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.listAdministrations.bind(controller)
);

// ---------------- Administration sheet (per cycle day) ----------------
// Nurses record administration (chemo.administration.record); doctors may
// too through chemo.cycle.manage.

router.get(
    "/plans/:planId/administration",
    authenticate,
    authorize("chemo.plan.read"),
    administrationSheetValidation,
    controller.getAdministrationSheet.bind(controller)
);

router.patch(
    "/administration/:administrationId/status",
    authenticate,
    authorizeAny("chemo.administration.record", "chemo.cycle.manage"),
    administrationStatusValidation,
    controller.updateAdministrationStatus.bind(controller)
);

router.post(
    "/plans/:planId/orders/:cycleNumber/:cycleDay/administration/complete",
    authenticate,
    authorizeAny("chemo.administration.record", "chemo.cycle.manage"),
    completeAdministrationDayValidation,
    controller.completeAdministrationDay.bind(controller)
);

// ---------------- Vitals ----------------

router.post(
    "/cycles/:cycleId/vitals",
    authenticate,
    authorize("chemo.vitals.record"),
    recordVitalsValidation,
    controller.recordVitals.bind(controller)
);

router.get(
    "/cycles/:cycleId/vitals",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.listVitals.bind(controller)
);

// ---------------- Adverse events ----------------

router.post(
    "/cycles/:cycleId/adverse-events",
    authenticate,
    authorize("chemo.adverse_event.record"),
    recordAdverseEventValidation,
    controller.recordAdverseEvent.bind(controller)
);

router.get(
    "/cycles/:cycleId/adverse-events",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.listAdverseEvents.bind(controller)
);

router.put(
    "/adverse-events/:adverseEventId",
    authenticate,
    authorize("chemo.adverse_event.record"),
    updateAdverseEventValidation,
    controller.updateAdverseEvent.bind(controller)
);

router.delete(
    "/adverse-events/:adverseEventId",
    authenticate,
    authorize("chemo.adverse_event.record"),
    removeAdverseEventValidation,
    controller.removeAdverseEvent.bind(controller)
);

// ---------------- Lab review ----------------

router.post(
    "/cycles/:cycleId/lab-review",
    authenticate,
    authorize("chemo.lab_review.record"),
    recordLabReviewValidation,
    controller.recordLabReview.bind(controller)
);

router.get(
    "/cycles/:cycleId/lab-review",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.listLabReviews.bind(controller)
);

// ---------------- Followup ----------------

router.post(
    "/cycles/:cycleId/followup",
    authenticate,
    authorizeAny("chemo.followup.record", "chemo.administration.record"),
    recordFollowupValidation,
    controller.recordFollowup.bind(controller)
);

router.get(
    "/cycles/:cycleId/followup",
    authenticate,
    authorize("chemo.plan.read"),
    cycleIdParamValidation,
    controller.listFollowups.bind(controller)
);



export default router;
