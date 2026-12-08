import { Router } from "express";
import { AppointmentController } from "./appointment.controller";
import { authenticate } from "../auth/auth.middleware";
import { authorize, authorizeRoles } from "../../middleware/authorize";
import { branchScope } from "../../middleware/branchScope";
import {
    createAppointmentValidation,
    updateAppointmentValidation,
    updateAppointmentStatusValidation,
    getAppointmentsValidation,
    getAvailableSlotsValidation,
    getDoctorSlotSummaryValidation,
    getDoctorWeekSlotSummaryValidation,
    getPatientCountValidation,
    cancelAppointmentValidation,
    updateChemoFitnessValidation
} from "./appointment.validation";
import { DoctorTransferController } from "../doctor-transfer/doctorTransfer.controller";
import {
    transferPreviewValidation,
    getRescheduleQueueValidation,
    processRescheduleActionValidation
} from "../doctor-transfer/doctorTransfer.validation";
import { DOCTOR_TRANSFER_ROLES } from "../doctor-transfer/doctorTransfer.routes";

const router = Router();

const controller = new AppointmentController();
const transferController = new DoctorTransferController();

// Doctor-transfer related routes - registered before the "/:appointmentNo"
// catch-all below so single-segment paths like "/reschedule-queue" aren't
// swallowed by it (same trap documented in branch.routes.ts).
router.get(
    "/reschedule-queue",
    authenticate,
    authorize("doctor.transfer"),
    authorizeRoles(...DOCTOR_TRANSFER_ROLES),
    getRescheduleQueueValidation,
    transferController.getRescheduleQueue.bind(transferController)
);

router.put(
    "/reschedule/:appointmentId",
    authenticate,
    authorize("doctor.transfer"),
    authorizeRoles(...DOCTOR_TRANSFER_ROLES),
    processRescheduleActionValidation,
    transferController.processRescheduleAction.bind(transferController)
);

router.post(
    "/transfer-preview",
    authenticate,
    authorize("doctor.transfer"),
    authorizeRoles(...DOCTOR_TRANSFER_ROLES),
    transferPreviewValidation,
    transferController.transferPreview.bind(transferController)
);

router.post(
    "/",
    authenticate,
    authorize("appointment.create"),
    createAppointmentValidation,
    controller.createAppointment.bind(controller)
);

router.get(
    "/",
    authenticate,
    authorize("appointment.read"),
    branchScope,
    getAppointmentsValidation,
    controller.getAppointments.bind(controller)
);

router.get(
    "/available-slots",
    authenticate,
    authorize("appointment.read"),
    branchScope,
    getAvailableSlotsValidation,
    controller.getAvailableSlots.bind(controller)
);

router.get(
    "/doctor-slot-summary",
    authenticate,
    branchScope,
    getDoctorSlotSummaryValidation,
    controller.getDoctorSlotSummary.bind(controller)
);

router.get(
    "/doctor-week-slot-summary",
    authenticate,
    branchScope,
    getDoctorWeekSlotSummaryValidation,
    controller.getDoctorWeekSlotSummary.bind(controller)
);

router.get(
    "/patient-count",
    authenticate,
    authorize("appointment.read"),
    branchScope,
    getPatientCountValidation,
    controller.getDistinctPatientCount.bind(controller)
);

router.get(
    "/:appointmentNo",
    authenticate,
    authorize("appointment.read"),
    branchScope,
    controller.getAppointmentByNumber.bind(controller)
);

router.put(
    "/:appointmentNo",
    authenticate,
    authorize("appointment.update"),
    updateAppointmentValidation,
    controller.updateAppointment.bind(controller)
);

router.patch(
    "/:appointmentNo/status",
    authenticate,
    authorize("appointment.update"),
    updateAppointmentStatusValidation,
    controller.updateAppointmentStatus.bind(controller)
);

router.post(
    "/:appointmentNo/sandwich",
    authenticate,
    authorize("appointment.update"),
    controller.sandwichAppointment.bind(controller)
);

router.patch(
    "/:appointmentNo/chemo-fitness",
    authenticate,
    authorize("appointment.update"),
    updateChemoFitnessValidation,
    controller.updateChemoFitness.bind(controller)
);

// Soft cancellation only - appointments are never physically deleted.
router.delete(
    "/:appointmentNo",
    authenticate,
    authorize("appointment.cancel"),
    cancelAppointmentValidation,
    controller.cancelAppointment.bind(controller)
);

export default router;
