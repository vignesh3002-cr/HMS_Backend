"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const error_middleware_1 = require("../../middleware/error.middleware");
const express_validator_1 = require("express-validator");
const lab_test_master_service_1 = __importDefault(require("./lab-test-master.service"));
class LabTestMasterController {
    async create(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    errors: errors.array()
                });
            }
            const authUser = req.user;
            const test = await lab_test_master_service_1.default.create(req.body, {
                branch_id: authUser?.branch_id,
                user_id: authUser?.user_id
            });
            return res.status(201).json({
                success: true,
                message: "Lab Test created successfully",
                data: test
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async getAllParameters(req, res) {
        try {
            const parameters = await lab_test_master_service_1.default.getAllParameters();
            return res.status(200).json({
                success: true,
                data: parameters
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
    async getAll(req, res) {
        try {
            const tests = await lab_test_master_service_1.default.getAll();
            return res.status(200).json({
                success: true,
                data: tests
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
    async getById(req, res) {
        try {
            const test = await lab_test_master_service_1.default.getById(String(req.params.id));
            return res.status(200).json({
                success: true,
                data: test
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 404);
        }
    }
    async update(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    errors: errors.array()
                });
            }
            const test = await lab_test_master_service_1.default.update(String(req.params.id), req.body);
            return res.status(200).json({
                success: true,
                message: "Lab Test updated successfully",
                data: test
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async delete(req, res) {
        try {
            await lab_test_master_service_1.default.delete(String(req.params.id));
            return res.status(200).json({
                success: true,
                message: "Lab Test deleted successfully"
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
}
exports.default = new LabTestMasterController();
