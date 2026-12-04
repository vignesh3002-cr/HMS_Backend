"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DepartmentController = void 0;
const error_middleware_1 = require("../../middleware/error.middleware");
const department_services_1 = require("./department.services");
const departmentService = new department_services_1.DepartmentService();
class DepartmentController {
    async getAllDepartments(req, res) {
        try {
            const departments = await departmentService.getAllDepartments();
            return res.status(200).json({
                success: true,
                data: departments
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async createDepartment(req, res) {
        try {
            const department = await departmentService.createDepartment(req.body);
            return res.status(201).json({
                success: true,
                data: department
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
}
exports.DepartmentController = DepartmentController;
