import { Request, Response } from "express";
import { validationResult } from "express-validator";
import { AppointmentService } from "./appointment.service";

const service = new AppointmentService();

export class AppointmentController {

    async createAppointment(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const createdBy = (req as any).user?.role || "SYSTEM";

            const appointment = await service.bookAppointment(
                req.body,
                createdBy
            );

            return res.status(201).json({
                success: true,
                message: "Appointment booked successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async getAppointments(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const appointments = await service.getAppointments({
                branchId: req.query.branchId as string,
                employeeId: req.query.employeeId as string,
                patientId: req.query.patientId as string,
                status: req.query.status as string,
                date: req.query.date as string,
                dateFrom: req.query.dateFrom as string,
                dateTo: req.query.dateTo as string,
                sortBy: req.query.sortBy as any,
                sortOrder: req.query.sortOrder as any,
                page: Number(req.query.page || 1),
                limit: Number(req.query.limit || 10)
            });

            return res.json({
                success: true,
                message: "Appointments fetched successfully",
                data: appointments
            });

        } catch (error: any) {
            return res.status(500).json({
                success: false,
                message: error.message
            });
        }
    }

    async getDistinctPatientCount(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const summary = await service.getDistinctPatientCount(
                req.query.employeeId as string,
                (req.query.branchId as string) || null
            );

            return res.json({
                success: true,
                message: "Distinct patient count fetched successfully",
                data: summary
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async getAvailableSlots(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const duration = req.query.duration ? Number(req.query.duration) : undefined;
            const slots = await service.getAvailableSlots(
                req.query.employeeId as string,
                req.query.branchId as string,
                req.query.date as string,
                duration
            );

            return res.json({
                success: true,
                message: "Available slots fetched successfully",
                data: slots
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async getDoctorSlotSummary(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const summary = await service.getDoctorSlotSummary(
                req.query.employeeId as string,
                req.query.date as string,
                (req.query.branchId as string) || null
            );

            return res.json({
                success: true,
                message: "Doctor slot summary fetched successfully",
                data: summary
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async getDoctorWeekSlotSummary(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const summary = await service.getDoctorWeekSlotSummary(
                req.query.employeeId as string,
                req.query.date as string,
                (req.query.branchId as string) || null
            );

            return res.json({
                success: true,
                message: "Doctor week slot summary fetched successfully",
                data: summary
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async getAppointmentByNumber(req: Request, res: Response) {
        try {
            const appointment = await service.getAppointmentByNumber(
                req.params.appointmentNo as string
            );

            const role = String((req as any).user?.role ?? "").toUpperCase();
            const scopedBranchId = req.query.branchId as string | undefined;
            if (
                role === "NURSE" &&
                scopedBranchId &&
                (appointment as any)?.branch_id !== scopedBranchId
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Forbidden. You don't have access to this branch.",
                });
            }

            return res.json({
                success: true,
                message: "Appointment fetched successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(404).json({
                success: false,
                message: error.message
            });
        }
    }

    async updateAppointment(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const appointment = await service.updateAppointment(
                req.params.appointmentNo as string,
                req.body,
                (req as any).user?.user_id || "SYSTEM"
            );

            return res.json({
                success: true,
                message: "Appointment updated successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async updateAppointmentStatus(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const cancelledBy =
                req.body.cancelled_by?.trim() ||
                (req as any).user?.employee_id ||
                (req as any).user?.username ||
                (req as any).user?.user_id ||
                (req as any).user?.id ||
                "admin";
            const appointment = await service.updateAppointmentStatus(
                req.params.appointmentNo as string,
                req.body.status,
                req.body.cancel_reason,
                cancelledBy
            );

            return res.json({
                success: true,
                message: "Appointment status updated successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async updateChemoFitness(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const appointmentNo = req.params.appointmentNo as string;
            const evaluatedBy = (req as any).user?.employee_id || (req as any).user?.user_id || "DOCTOR";
            const appointment = await service.updateChemoFitness(
                appointmentNo,
                {
                    fitness: req.body.fitness,
                    reason: req.body.reason,
                    notes: req.body.notes,
                    evaluatedBy
                }
            );

            return res.json({
                success: true,
                message: "Chemotherapy fitness status updated successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async cancelAppointment(req: Request, res: Response) {
        try {
            const errors = validationResult(req);

            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }

            const cancelledBy =
                req.body.cancelled_by?.trim() ||
                (req as any).user?.employee_id ||
                (req as any).user?.username ||
                (req as any).user?.user_id ||
                (req as any).user?.id ||
                "admin";

            const appointment = await service.cancelAppointment(
                req.params.appointmentNo as string,
                req.body.cancel_reason,
                cancelledBy
            );

            return res.json({
                success: true,
                message: "Appointment cancelled successfully",
                data: appointment
            });

        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }

    async sandwichAppointment(req: Request, res: Response) {
        try {
            const appointmentNo = req.params.appointmentNo as string;
            const { insertAfterAppointmentNo } = req.body;

            const result = await service.sandwichAppointment(
                appointmentNo,
                insertAfterAppointmentNo
            );

            return res.json({
                success: true,
                message: "Appointment successfully sandwiched into queue",
                data: result
            });
        } catch (error: any) {
            return res.status(400).json({
                success: false,
                message: error.message || "Failed to sandwich appointment"
            });
        }
    }
}