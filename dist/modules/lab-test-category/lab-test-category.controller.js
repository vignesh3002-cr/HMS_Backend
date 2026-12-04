"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const error_middleware_1 = require("../../middleware/error.middleware");
const express_validator_1 = require("express-validator");
const lab_test_category_service_1 = __importDefault(require("./lab-test-category.service"));
class LabTestCategoryController {
    async create(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    errors: errors.array()
                });
            }
            const category = await lab_test_category_service_1.default.create(req.body);
            return res.status(201).json({
                success: true,
                message: "Lab Test Category created successfully",
                data: category
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async getAll(req, res) {
        try {
            const categories = await lab_test_category_service_1.default.getAll();
            return res.json({
                success: true,
                data: categories
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
    async getById(req, res) {
        try {
            const category = await lab_test_category_service_1.default.getById(String(req.params.id));
            return res.json({
                success: true,
                data: category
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
            const category = await lab_test_category_service_1.default.update(String(req.params.id), req.body);
            return res.json({
                success: true,
                message: "Lab Test Category updated successfully",
                data: category
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async delete(req, res) {
        try {
            await lab_test_category_service_1.default.delete(String(req.params.id));
            return res.json({
                success: true,
                message: "Lab Test Category deleted successfully"
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
}
exports.default = new LabTestCategoryController();
