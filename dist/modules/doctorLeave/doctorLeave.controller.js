"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DoctorLeaveController = void 0;
const error_middleware_1 = require("../../middleware/error.middleware");
const express_validator_1 = require("express-validator");
const doctorLeave_service_1 = require("./doctorLeave.service");
const doctorLeave_constants_1 = require("./doctorLeave.constants");
class DoctorLeaveController {
    service = new doctorLeave_service_1.DoctorLeaveService();
    applyLeave = async (req, res) => {
        try {
            const employeeId = String(req.params.employeeId);
            // Get the logged-in user from the JWT.
            // Do NOT trust requested_by from the frontend.
            const authUser = req.user;
            if (!authUser?.user_id) {
                return res.status(401).json({
                    success: false,
                    message: "Authenticated user not found"
                });
            }
            const requestedBy = String(authUser.user_id);
            const role = String(authUser.role ?? "").toUpperCase();
            console.log("employeeId =", employeeId);
            console.log("requestedBy =", requestedBy);
            console.log("role =", role);
            const result = await this.service.applyLeave(employeeId, req.body, requestedBy, role);
            return res.status(201).json({
                success: true,
                ...result
            });
        }
        catch (error) {
            console.error(error);
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
    approveLeave = async (req, res) => {
        try {
            const leaveId = String(req.params.leaveId);
            const authUser = req.user;
            if (!authUser?.user_id) {
                return res.status(401).json({
                    success: false,
                    message: "Authenticated user not found"
                });
            }
            // Use the logged-in user's ID.
            // Do NOT trust approved_by from the frontend.
            const approvedBy = String(authUser.user_id);
            console.log("leaveId =", leaveId);
            console.log("approvedBy =", approvedBy);
            const result = await this.service.approveLeave(leaveId, req.body, approvedBy);
            return res.json({
                success: true,
                ...result
            });
        }
        catch (error) {
            console.error(error);
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
    rejectLeave = async (req, res) => {
        try {
            const leaveId = String(req.params.leaveId);
            const authUser = req.user;
            if (!authUser?.user_id) {
                return res.status(401).json({
                    success: false,
                    message: "Authenticated user not found"
                });
            }
            // Use logged-in user's ID.
            const rejectedBy = String(authUser.user_id);
            console.log("leaveId =", leaveId);
            console.log("rejectedBy =", rejectedBy);
            const result = await this.service.rejectLeave(leaveId, req.body, rejectedBy);
            return res.json({
                success: true,
                ...result
            });
        }
        catch (error) {
            console.error(error);
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
    getDoctorLeaves = async (req, res) => {
        try {
            const result = await this.service.getDoctorLeaves({
                employee_id: req.query.employee_id,
                branchId: req.query.branchId,
                status: req.query.status,
                page: req.query.page
                    ? Number(req.query.page)
                    : doctorLeave_constants_1.LEAVE_DEFAULT_PAGE,
                limit: req.query.limit
                    ? Math.min(Math.max(Number(req.query.limit) || doctorLeave_constants_1.LEAVE_DEFAULT_LIMIT, 1), 100)
                    : doctorLeave_constants_1.LEAVE_DEFAULT_LIMIT
            });
            return res.json(result);
        }
        catch (error) {
            console.error(error);
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
    queueRescheduleForLeave = async (req, res) => {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const employeeId = String(req.params.employeeId);
            const authUser = req.user;
            const createdBy = String(authUser?.user_id ?? "SYSTEM");
            const summary = await this.service.queueRescheduleForLeave(employeeId, {
                date_from: req.body.date_from,
                date_to: req.body.date_to,
                reason: req.body.reason,
                priority: req.body.priority
            }, createdBy);
            return res.json({
                success: true,
                message: `${summary.queued} appointment(s) added to the reschedule queue`,
                data: summary
            });
        }
        catch (error) {
            console.error(error);
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
    getLeaveConflicts = async (req, res) => {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    message: errors.array()[0].msg,
                    errors: errors.array()
                });
            }
            const employeeId = String(req.params.employeeId);
            const conflicts = await this.service.getLeaveConflicts(employeeId, {
                date_from: req.query.date_from,
                date_to: req.query.date_to
            });
            return res.json({
                success: true,
                message: "Conflicting appointments fetched successfully",
                data: conflicts
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    };
}
exports.DoctorLeaveController = DoctorLeaveController;
