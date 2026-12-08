"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.doctorScheduleController = void 0;
const error_middleware_1 = require("../../middleware/error.middleware");
const doctorSchedule_service_1 = require("./doctorSchedule.service");
class DoctorScheduleController {
    /**
     * POST
     * Create ADD / OVERRIDE / CANCEL schedule change
     */
    async createScheduleChange(req, res) {
        try {
            const payload = req.body;
            const bypassHeader = (req.headers['x-bypass-pending-transfer'] || '').toString().toLowerCase();
            const bypass = bypassHeader === 'true';
            const authUser = req.user || {};
            const isAdmin = ['HEAD_ADMIN', 'SUPER_ADMIN', 'BRANCH_ADMIN'].includes(String(authUser.role ?? '').toUpperCase());
            const result = await doctorSchedule_service_1.doctorScheduleService.createScheduleChange(payload, bypass && isAdmin);
            res.status(201).json({
                success: true,
                message: "Doctor schedule change created successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Create doctor schedule change error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to create doctor schedule change";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * GET
     * Get all active schedule changes for a doctor
     */
    async getDoctorScheduleChanges(req, res) {
        try {
            const { employeeId } = req.params;
            if (!employeeId) {
                res.status(400).json({
                    success: false,
                    message: "employeeId is required",
                });
                return;
            }
            const rawResult = await doctorSchedule_service_1.doctorScheduleService.getDoctorScheduleChanges(String(employeeId));
            const role = String(req.user?.role ?? "").toUpperCase();
            const scopedBranchId = req.query.branchId;
            const result = role === "NURSE" && scopedBranchId && Array.isArray(rawResult)
                ? rawResult.filter((item) => item.branch_id === scopedBranchId)
                : rawResult;
            res.status(200).json({
                success: true,
                data: result,
            });
        }
        catch (error) {
            console.error("Get doctor schedule changes error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to get doctor schedule changes";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * GET
     * Get schedule changes for a doctor on a specific date
     */
    async getScheduleChangesByDate(req, res) {
        try {
            const { employeeId, date } = req.params;
            if (!employeeId || !date) {
                res.status(400).json({
                    success: false,
                    message: "employeeId and date are required",
                });
                return;
            }
            const rawResult = await doctorSchedule_service_1.doctorScheduleService.getScheduleChangesByDate(String(employeeId), String(date));
            const role = String(req.user?.role ?? "").toUpperCase();
            const scopedBranchId = req.query.branchId;
            const result = role === "NURSE" && scopedBranchId && Array.isArray(rawResult)
                ? rawResult.filter((item) => item.branch_id === scopedBranchId)
                : rawResult;
            res.status(200).json({
                success: true,
                data: result,
            });
        }
        catch (error) {
            console.error("Get schedule changes by date error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to get schedule changes";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * GET
     * Get all recurring weekly schedules for a doctor,
     * including inactive rows.
     */
    async getRecurringSchedules(req, res) {
        try {
            const { employeeId } = req.params;
            if (!employeeId) {
                res.status(400).json({
                    success: false,
                    message: "employeeId is required",
                });
                return;
            }
            const requestedBranchId = typeof req.query.branch_id === "string"
                ? req.query.branch_id
                : undefined;
            const role = String(req.user?.role ?? "").toUpperCase();
            const scopedBranchId = req.query.branchId;
            if (role === "NURSE" && scopedBranchId) {
                if (requestedBranchId && requestedBranchId !== scopedBranchId) {
                    res.status(403).json({
                        success: false,
                        message: "Forbidden. You don't have access to this branch.",
                    });
                    return;
                }
            }
            const branchId = role === "NURSE" && scopedBranchId
                ? scopedBranchId
                : requestedBranchId;
            const result = await doctorSchedule_service_1.doctorScheduleService.getRecurringSchedules(String(employeeId), branchId);
            res.status(200).json({
                success: true,
                data: result,
            });
        }
        catch (error) {
            console.error("Get recurring schedules error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to get recurring schedules";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * PATCH
     * Toggle the recurring weekly schedule for a
     * doctor + branch + day_of_week on/off.
     */
    async toggleRecurringDay(req, res) {
        try {
            const payload = req.body;
            const result = await doctorSchedule_service_1.doctorScheduleService.toggleRecurringDay(payload);
            res.status(200).json({
                success: true,
                message: "Recurring schedule updated successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Toggle recurring schedule error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to toggle recurring schedule";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * POST
     * Add a single recurring slot to the doctor_schedule
     * template (applies to every upcoming occurrence of
     * that weekday).
     */
    async createRecurringSlot(req, res) {
        try {
            const { employeeId } = req.params;
            if (!employeeId) {
                res.status(400).json({
                    success: false,
                    message: "employeeId is required",
                });
                return;
            }
            const payload = req.body;
            const result = await doctorSchedule_service_1.doctorScheduleService.createRecurringSlot({
                ...payload,
                employee_id: String(employeeId),
            });
            res.status(201).json({
                success: true,
                message: "Recurring slot created successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Create recurring slot error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to create recurring slot";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * DELETE
     * Soft-close a single recurring slot in the
     * doctor_schedule template.
     */
    async deleteRecurringSlot(req, res) {
        try {
            const { employeeId, scheduleId } = req.params;
            if (!employeeId || !scheduleId) {
                res.status(400).json({
                    success: false,
                    message: "employeeId and scheduleId are required",
                });
                return;
            }
            const scheduleIdBigInt = BigInt(String(scheduleId));
            const result = await doctorSchedule_service_1.doctorScheduleService.deleteRecurringSlot(scheduleIdBigInt, String(employeeId), req.user?.user_id || "SYSTEM");
            res.status(200).json({
                success: true,
                message: "Recurring slot deleted successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Delete recurring slot error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to delete recurring slot";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * PUT
     * Update a single recurring slot in the
     * doctor_schedule template.
     */
    async updateRecurringSlot(req, res) {
        try {
            const { employeeId, scheduleId } = req.params;
            if (!employeeId || !scheduleId) {
                res.status(400).json({
                    success: false,
                    message: "employeeId and scheduleId are required",
                });
                return;
            }
            const scheduleIdBigInt = BigInt(String(scheduleId));
            const payload = req.body;
            const result = await doctorSchedule_service_1.doctorScheduleService.updateRecurringSlot(scheduleIdBigInt, String(employeeId), payload);
            res.status(200).json({
                success: true,
                message: "Recurring slot updated successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Update recurring slot error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to update recurring slot";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * PATCH
     * Update an existing schedule change
     */
    async updateScheduleChange(req, res) {
        try {
            const { changeId } = req.params;
            if (!changeId) {
                res.status(400).json({
                    success: false,
                    message: "changeId is required",
                });
                return;
            }
            const changeIdBigInt = BigInt(String(changeId));
            const payload = req.body;
            const result = await doctorSchedule_service_1.doctorScheduleService.updateScheduleChange(changeIdBigInt, payload);
            res.status(200).json({
                success: true,
                message: "Doctor schedule change updated successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Update doctor schedule change error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to update doctor schedule change";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * PATCH
     * Deactivate a schedule change
     */
    async cancelScheduleChange(req, res) {
        try {
            const { changeId } = req.params;
            if (!changeId) {
                res.status(400).json({
                    success: false,
                    message: "changeId is required",
                });
                return;
            }
            const changeIdBigInt = BigInt(String(changeId));
            const result = await doctorSchedule_service_1.doctorScheduleService.cancelScheduleChange(changeIdBigInt);
            res.status(200).json({
                success: true,
                message: "Schedule change cancelled successfully",
                data: result,
            });
        }
        catch (error) {
            console.error("Cancel schedule change error:", error);
            const message = error instanceof Error
                ? error.message
                : "Failed to cancel schedule change";
            res.status(400).json({
                success: false,
                message,
            });
        }
    }
    /**
     * GET
     * Batch get all active doctor schedules (1 fast query for schedule grid views)
     */
    async getAllActiveSchedules(req, res) {
        try {
            const branchId = req.query.branchId;
            const data = await doctorSchedule_service_1.doctorScheduleService.getAllActiveSchedules(branchId);
            res.status(200).json({
                success: true,
                message: "Active doctor schedules fetched successfully",
                data
            });
        }
        catch (error) {
            console.error("Get all active schedules error:", error);
            (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
}
exports.doctorScheduleController = new DoctorScheduleController();
