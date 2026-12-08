"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppointmentController = void 0;
const express_validator_1 = require("express-validator");
const appointment_service_1 = require("./appointment.service");
const service = new appointment_service_1.AppointmentService();
class AppointmentController {
    async createAppointment(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const createdBy = req.user?.role || "SYSTEM";
            const appointment = await service.bookAppointment(req.body, createdBy);
            return res.status(201).json({
                success: true,
                message: "Appointment booked successfully",
                data: appointment
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getAppointments(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const appointments = await service.getAppointments({
                branchId: req.query.branchId,
                employeeId: req.query.employeeId,
                patientId: req.query.patientId,
                status: req.query.status,
                date: req.query.date,
                dateFrom: req.query.dateFrom,
                dateTo: req.query.dateTo,
                sortBy: req.query.sortBy,
                sortOrder: req.query.sortOrder,
                page: Number(req.query.page || 1),
                limit: Number(req.query.limit || 10)
            });
            return res.json({
                success: true,
                message: "Appointments fetched successfully",
                data: appointments
            });
        }
        catch (error) {
            return res.status(500).json({
                success: false,
                message: error.message
            });
        }
    }
    async getDistinctPatientCount(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const summary = await service.getDistinctPatientCount(req.query.employeeId, req.query.branchId || null);
            return res.json({
                success: true,
                message: "Distinct patient count fetched successfully",
                data: summary
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getAvailableSlots(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const duration = req.query.duration ? Number(req.query.duration) : undefined;
            const slots = await service.getAvailableSlots(req.query.employeeId, req.query.branchId, req.query.date, duration);
            return res.json({
                success: true,
                message: "Available slots fetched successfully",
                data: slots
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getDoctorSlotSummary(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const summary = await service.getDoctorSlotSummary(req.query.employeeId, req.query.date, req.query.branchId || null);
            return res.json({
                success: true,
                message: "Doctor slot summary fetched successfully",
                data: summary
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getDoctorWeekSlotSummary(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const summary = await service.getDoctorWeekSlotSummary(req.query.employeeId, req.query.date, req.query.branchId || null);
            return res.json({
                success: true,
                message: "Doctor week slot summary fetched successfully",
                data: summary
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getAppointmentByNumber(req, res) {
        try {
            const appointment = await service.getAppointmentByNumber(req.params.appointmentNo);
            const role = String(req.user?.role ?? "").toUpperCase();
            const scopedBranchId = req.query.branchId;
            if (role === "NURSE" &&
                scopedBranchId &&
                appointment?.branch_id !== scopedBranchId) {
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
        }
        catch (error) {
            return res.status(404).json({
                success: false,
                message: error.message
            });
        }
    }
    async updateAppointment(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const appointment = await service.updateAppointment(req.params.appointmentNo, req.body, req.user?.user_id || "SYSTEM");
            return res.json({
                success: true,
                message: "Appointment updated successfully",
                data: appointment
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async updateAppointmentStatus(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const cancelledBy = req.body.cancelled_by?.trim() ||
                req.user?.employee_id ||
                req.user?.username ||
                req.user?.user_id ||
                req.user?.id ||
                "admin";
            const appointment = await service.updateAppointmentStatus(req.params.appointmentNo, req.body.status, req.body.cancel_reason, cancelledBy);
            return res.json({
                success: true,
                message: "Appointment status updated successfully",
                data: appointment
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async updateChemoFitness(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const appointmentNo = req.params.appointmentNo;
            const evaluatedBy = req.user?.employee_id || req.user?.user_id || "DOCTOR";
            const appointment = await service.updateChemoFitness(appointmentNo, {
                fitness: req.body.fitness,
                reason: req.body.reason,
                notes: req.body.notes,
                evaluatedBy
            });
            return res.json({
                success: true,
                message: "Chemotherapy fitness status updated successfully",
                data: appointment
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async cancelAppointment(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const cancelledBy = req.body.cancelled_by?.trim() ||
                req.user?.employee_id ||
                req.user?.username ||
                req.user?.user_id ||
                req.user?.id ||
                "admin";
            const appointment = await service.cancelAppointment(req.params.appointmentNo, req.body.cancel_reason, cancelledBy);
            return res.json({
                success: true,
                message: "Appointment cancelled successfully",
                data: appointment
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async sandwichAppointment(req, res) {
        try {
            const appointmentNo = req.params.appointmentNo;
            const { insertAfterAppointmentNo } = req.body;
            const result = await service.sandwichAppointment(appointmentNo, insertAfterAppointmentNo);
            return res.json({
                success: true,
                message: "Appointment successfully sandwiched into queue",
                data: result
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message || "Failed to sandwich appointment"
            });
        }
    }
}
exports.AppointmentController = AppointmentController;
