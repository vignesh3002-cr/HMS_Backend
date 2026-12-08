import { Request, Response } from "express";
import { AuthRequest } from "../auth/auth.middleware";
import { NurseService } from "./nurse.service";

const service = new NurseService();

export class NurseController {
    async getStationSummary(req: Request, res: Response) {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user?.user_id;
            const branchId = (req.query.branchId as string | undefined)?.trim();
            if (!userId) {
                return res.status(401).json({ success: false, message: "Unauthorized" });
            }
            if (!branchId) {
                return res.status(400).json({
                    success: false,
                    message: "A branch must be selected for the Nursing Station.",
                });
            }

            const date = typeof req.query.date === "string" ? req.query.date : undefined;
            const data = await service.getStationSummary(userId, branchId, date);
            return res.json({
                success: true,
                message: "Nursing station summary fetched successfully",
                data,
            });
        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error?.message ?? "Failed to load nursing station summary",
            });
        }
    }

    async saveHandover(req: Request, res: Response) {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user?.user_id;
            const branchId = (req.query.branchId as string | undefined)?.trim();
            if (!userId) {
                return res.status(401).json({ success: false, message: "Unauthorized" });
            }
            if (!branchId) {
                return res.status(400).json({
                    success: false,
                    message: "Branch scope is required.",
                });
            }

            const admissionId = String(req.body?.admission_id ?? "").trim();
            const handoverNotes = String(req.body?.handover_notes ?? "").trim();
            if (!admissionId || !handoverNotes) {
                return res.status(400).json({
                    success: false,
                    message: "admission_id and handover_notes are required",
                });
            }

            const data = await service.saveHandover(userId, branchId, admissionId, handoverNotes);
            return res.json({
                success: true,
                message: "Shift handover note saved successfully",
                data,
            });
        } catch (error: any) {
            console.error("[NurseController.getPrescribedMedications]", error);
            const status = /forbidden/i.test(error?.message) ? 403 : 400;
            return res.status(status).json({
                success: false,
                message: error?.message ?? "Failed to save handover note",
            });
        }
    }

    async getPrescribedMedications(req: Request, res: Response) {
        try {
            const branchId = (req.query.branchId as string | undefined)?.trim();
            const patientId = String(req.query.patientId ?? "").trim();
            if (!branchId) {
                return res.status(400).json({ success: false, message: "Branch scope is required." });
            }
            if (!patientId) {
                return res.status(400).json({ success: false, message: "patientId is required" });
            }
            const data = await service.getPrescribedMedications(branchId, patientId);
            return res.json({
                success: true,
                message: "Prescribed medications fetched successfully",
                data,
            });
        } catch (error: any) {
            console.error("[NurseController.getPrescribedMedications]", error);
            const status = /forbidden/i.test(error?.message) ? 403 : 400;
            return res.status(status).json({
                success: false,
                message: error?.message ?? "Failed to load prescribed medications",
            });
        }
    }

    async administerPrescribedMedication(req: Request, res: Response) {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user?.user_id;
            const branchId = (req.query.branchId as string | undefined)?.trim();
            if (!userId) {
                return res.status(401).json({ success: false, message: "Unauthorized" });
            }
            if (!branchId) {
                return res.status(400).json({ success: false, message: "Branch scope is required." });
            }

            const patientId = String(req.body?.patient_id ?? "").trim();
            const itemId = String(req.body?.prescription_item_id ?? "").trim();
            const rawStatus = String(req.body?.status ?? "").toUpperCase();
            if (!patientId || !itemId || !["GIVEN", "SKIPPED", "PENDING"].includes(rawStatus)) {
                return res.status(400).json({
                    success: false,
                    message: "patient_id, prescription_item_id, and valid status (GIVEN, SKIPPED, PENDING) are required",
                });
            }

            const data = await service.administerPrescribedMedication(userId, branchId, {
                patient_id: patientId,
                prescription_item_id: itemId,
                encounter_no: req.body?.encounter_no ?? null,
                status: rawStatus as "GIVEN" | "SKIPPED" | "PENDING",
                notes: req.body?.notes,
            });
            return res.json({
                success: true,
                message: "Medication administration recorded successfully",
                data,
            });
        } catch (error: any) {
            console.error("[NurseController.getPrescribedMedications]", error);
            const status = /forbidden/i.test(error?.message) ? 403 : 400;
            return res.status(status).json({
                success: false,
                message: error?.message ?? "Failed to record medication administration",
            });
        }
    }

    async getMySchedule(req: Request, res: Response) {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user?.user_id;
            const branchId = (req.query.branchId as string | undefined)?.trim();
            if (!userId) {
                return res.status(401).json({ success: false, message: "Unauthorized" });
            }
            if (!branchId) {
                return res.status(400).json({
                    success: false,
                    message: "Branch scope is required.",
                });
            }

            const fromDate =
                typeof req.query.fromDate === "string" ? req.query.fromDate : undefined;
            const toDate =
                typeof req.query.toDate === "string" ? req.query.toDate : undefined;
            const data = await service.getMySchedule(userId, branchId, fromDate, toDate);
            return res.json({
                success: true,
                message: "Nurse schedule fetched successfully",
                data,
            });
        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error?.message ?? "Failed to load nurse schedule",
            });
        }
    }
}
