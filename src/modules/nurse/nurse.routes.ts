import { Router } from "express";
import { authenticate } from "../auth/auth.middleware";
import { authorizeRoles } from "../../middleware/authorize";
import { branchScope } from "../../middleware/branchScope";
import { NurseController } from "./nurse.controller";

const router = Router();
const controller = new NurseController();

const nurseStationRoles = authorizeRoles(
    "NURSE",
    "SUPER_ADMIN",
    "HEAD_ADMIN",
    "ADMIN",
    "BRANCH_ADMIN"
);

router.get(
    "/station-summary",
    authenticate,
    nurseStationRoles,
    branchScope,
    controller.getStationSummary.bind(controller)
);

router.post(
    "/handover",
    authenticate,
    nurseStationRoles,
    branchScope,
    controller.saveHandover.bind(controller)
);

router.get(
    "/prescribed-medications",
    authenticate,
    nurseStationRoles,
    branchScope,
    controller.getPrescribedMedications.bind(controller)
);

router.post(
    "/prescribed-medications/administer",
    authenticate,
    nurseStationRoles,
    branchScope,
    controller.administerPrescribedMedication.bind(controller)
);

router.get(
    "/my-schedule",
    authenticate,
    nurseStationRoles,
    branchScope,
    controller.getMySchedule.bind(controller)
);

export default router;
