"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LabOrderItemController = void 0;
const error_middleware_1 = require("../../middleware/error.middleware");
const express_validator_1 = require("express-validator");
const lab_order_item_service_1 = require("./lab-order-item.service");
const service = new lab_order_item_service_1.LabOrderItemService();
class LabOrderItemController {
    async create(req, res) {
        try {
            const errors = (0, express_validator_1.validationResult)(req);
            if (!errors.isEmpty()) {
                return res.status(400).json({
                    success: false,
                    errors: errors.array()
                });
            }
            const item = await service.create(req.body);
            return res.status(201).json({
                success: true,
                data: item
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async getAll(req, res) {
        try {
            const items = await service.getAll({
                patientId: req.query.patientId || undefined,
                appointmentId: req.query.appointmentId || undefined
            });
            return res.json({
                success: true,
                data: items
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
    async getById(req, res) {
        try {
            const item = await service.getById(req.params.id);
            return res.json({
                success: true,
                data: item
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
            const item = await service.update(req.params.id, req.body);
            return res.json({
                success: true,
                data: item
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 400);
        }
    }
    async delete(req, res) {
        try {
            await service.delete(req.params.id);
            return res.json({
                success: true,
                message: "Lab Order Item deleted successfully"
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 404);
        }
    }
    async generateBarcodes(req, res) {
        try {
            const { items } = req.body;
            if (!items || !Array.isArray(items) || items.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "An array of items with lab_order_item_id and barcode is required"
                });
            }
            const results = await service.generateBarcodes(items);
            return res.json({
                success: true,
                message: "Barcodes generated successfully",
                data: results
            });
        }
        catch (error) {
            return (0, error_middleware_1.handleControllerError)(res, error, 500);
        }
    }
}
exports.LabOrderItemController = LabOrderItemController;
