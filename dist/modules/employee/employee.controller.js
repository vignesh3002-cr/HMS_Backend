"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmployeeController = void 0;
const employee_service_1 = require("./employee.service");
const prisma_1 = __importDefault(require("../../config/prisma"));
const authorize_1 = require("../../middleware/authorize");
const service = new employee_service_1.EmployeeService();
class EmployeeController {
    async createEmployee(req, res) {
        try {
            // Log incoming (non-sensitive) request body for debugging
            try {
                const safeBody = {
                    username: req.body?.username,
                    email: req.body?.email,
                    mobile_no: req.body?.mobile_no,
                    department_id: req.body?.department_id,
                    branch_ids: Array.isArray(req.body?.branch_ids) ? req.body.branch_ids : undefined,
                    role_type: req.body?.role_type,
                };
                console.info("createEmployee request", safeBody);
            }
            catch (logErr) {
                console.error("Failed to log createEmployee request", logErr);
            }
            const createdBy = req.user?.user_id || "SYSTEM";
            const employee = await service.createEmployee(req.body, createdBy);
            return res.status(201).json({
                success: true,
                message: "Employee created successfully",
                data: employee
            });
        }
        catch (error) {
            // Log a minimal, non-sensitive subset of the request body to aid debugging.
            // Avoid logging passwords or other sensitive fields.
            try {
                const safeBody = {
                    username: req.body?.username,
                    email: req.body?.email,
                    mobile_no: req.body?.mobile_no,
                    department_id: req.body?.department_id,
                    branch_ids: Array.isArray(req.body?.branch_ids) ? req.body.branch_ids : undefined,
                };
                console.error("Failed to create employee", { error: error?.message, body: safeBody });
            }
            catch (logErr) {
                console.error("Failed to log createEmployee error", logErr);
            }
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }
    }
    async updateEmployee(req, res) {
        try {
            const employee = await service.updateEmployee(String(req.params.employeeId), req.body, req.user?.user_id);
            return res.status(200).json({
                success: true,
                data: employee
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async softDeleteSchedule(req, res) {
        try {
            const result = await service.softDeleteSchedule(String(req.params.employeeId), Number(req.params.schedule_id), req.user?.user_id || "SYSTEM");
            return res.status(200).json({
                success: true,
                message: result.message
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message || "Failed to delete schedule slot"
            });
        }
    }
    async softDeleteEmployee(req, res) {
        try {
            const result = await service.softDeleteEmployee(String(req.params.employeeId), req.user?.user_id || "SYSTEM");
            return res.status(200).json({
                success: true,
                message: result.message
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async restoreEmployee(req, res) {
        try {
            const result = await service.restoreEmployee(String(req.params.employeeId));
            return res.status(200).json({
                success: true,
                message: result.message
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getAllEmployees(req, res) {
        try {
            const query = {
                roleType: req.query.roleType,
                branchId: req.query.branchId,
                department: req.query.department,
                status: req.query.status !== undefined ? req.query.status === "true" : undefined,
                includeDeleted: req.query.includeDeleted === "true",
                search: req.query.search,
                page: req.query.page ? Number(req.query.page) : 1,
                limit: req.query.limit ? Number(req.query.limit) : 10,
                excludeEmployeeId: undefined,
                date: req.query.date,
            };
            // Admins never see their own record in employee lists - self
            // management happens only through the read-only own profile.
            const authReq = req;
            if (authReq.user && authorize_1.ADMIN_ROLES.includes(String(authReq.user.role ?? "").toUpperCase())) {
                const own = await prisma_1.default.employees.findUnique({
                    where: { user_id: authReq.user.user_id },
                    select: { employee_id: true },
                });
                query.excludeEmployeeId = own?.employee_id ?? undefined;
            }
            const result = await service.getEmployees(query);
            if (String(authReq.user?.role ?? "").toUpperCase() === "NURSE" &&
                query.branchId &&
                Array.isArray(result?.employees)) {
                result.employees = result.employees.map((emp) => ({
                    ...emp,
                    branches: Array.isArray(emp.branches)
                        ? emp.branches.filter((b) => b.branch_id === query.branchId)
                        : emp.branches,
                }));
            }
            return res.status(200).json({
                success: true,
                message: "Employees fetched successfully",
                data: result
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async updateEmployeePhoto(req, res) {
        try {
            const { employee_photo_URL } = req.body;
            if (!employee_photo_URL || typeof employee_photo_URL !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "employee_photo_URL is required"
                });
            }
            const employee = await service.updateEmployeePhoto(String(req.params.employeeId), employee_photo_URL);
            return res.status(200).json({
                success: true,
                message: "Photo updated successfully",
                data: employee
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    // GET /employees/me — the signed-in user's own full profile. Must be
    // matched before /:employeeId (which would otherwise treat "me" as an
    // id and fail with "Employee not found"). No branchScope here: self
    // access is not branch-filtered.
    async getMyProfile(req, res) {
        try {
            const userId = req.user?.user_id;
            if (!userId) {
                return res.status(401).json({
                    success: false,
                    message: "Unauthorized"
                });
            }
            const own = await prisma_1.default.employees.findUnique({
                where: { user_id: userId },
                select: { employee_id: true },
            });
            if (!own?.employee_id) {
                return res.status(404).json({
                    success: false,
                    message: "No employee profile is linked to this account."
                });
            }
            const employee = await service.getEmployeeById(own.employee_id);
            return res.status(200).json({
                success: true,
                data: employee
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
    async getEmployeeById(req, res) {
        try {
            console.log("Fetching employee by ID:", req.params.employeeId);
            const employee = await service.getEmployeeById(String(req.params.employeeId));
            const authReq = req;
            const scopedBranchId = req.query.branchId;
            if (String(authReq.user?.role ?? "").toUpperCase() === "NURSE" &&
                !authReq.isSelfAccess &&
                scopedBranchId) {
                const belongsToBranch = employee?.employee?.branch_id === scopedBranchId ||
                    (Array.isArray(employee?.branches) &&
                        employee.branches.some((b) => b.branch_id === scopedBranchId));
                if (!belongsToBranch) {
                    return res.status(403).json({
                        success: false,
                        message: "Forbidden. You don't have access to this branch.",
                    });
                }
                if (Array.isArray(employee.branches)) {
                    employee.branches = employee.branches.filter((b) => b.branch_id === scopedBranchId);
                }
                if (Array.isArray(employee.doctorSchedules)) {
                    employee.doctorSchedules = employee.doctorSchedules.filter((s) => s.branch_id === scopedBranchId);
                }
            }
            return res.status(200).json({
                success: true,
                data: employee
            });
        }
        catch (error) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }
    }
}
exports.EmployeeController = EmployeeController;
