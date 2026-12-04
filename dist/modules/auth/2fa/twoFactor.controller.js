"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.twoFactorController = exports.TwoFactorController = void 0;
const error_middleware_1 = require("../../../middleware/error.middleware");
const twoFactor_service_1 = require("./twoFactor.service");
/**
 * Robustly extracts the authenticated user ID from JWT payload
 * (handles user_id, id, and userId variants)
 */
function getAuthUserId(req) {
    const user = req.user;
    const id = user?.user_id ?? user?.id ?? user?.userId;
    if (!id) {
        throw new Error("Unauthorized: User ID not found in session token");
    }
    return String(id);
}
class TwoFactorController {
    async getStatus(req, res) {
        try {
            const userId = getAuthUserId(req);
            const status = await twoFactor_service_1.twoFactorService.getStatus(userId);
            res.status(200).json({ success: true, data: status });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async setupTotp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const result = await twoFactor_service_1.twoFactorService.setupTotp(userId);
            res.status(200).json({ success: true, data: result });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async confirmTotp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { secret, code } = req.body;
            if (!secret || !code) {
                res.status(400).json({ success: false, message: "Secret and 6-digit code are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.confirmTotp(userId, secret, code);
            res.status(200).json({ success: true, data: result });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async disableTwoFactor(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { password } = req.body;
            if (!password) {
                res.status(400).json({ success: false, message: "Password is required to disable 2FA" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.disableTwoFactor(userId, password);
            res.status(200).json({ success: true, data: result });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async sendAlternateEmailOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { alternateEmail } = req.body;
            const result = await twoFactor_service_1.twoFactorService.sendAlternateEmailOtp(userId, alternateEmail);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async confirmAlternateEmail(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { alternateEmail, code } = req.body;
            const result = await twoFactor_service_1.twoFactorService.confirmAlternateEmail(userId, alternateEmail, code);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async removeAlternateEmail(req, res) {
        try {
            const userId = getAuthUserId(req);
            const result = await twoFactor_service_1.twoFactorService.removeAlternateEmail(userId);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async sendAlternateMobileOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { alternateMobile, viaWhatsApp } = req.body;
            const result = await twoFactor_service_1.twoFactorService.sendAlternateMobileOtp(userId, alternateMobile, Boolean(viaWhatsApp));
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async confirmAlternateMobile(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { alternateMobile, code } = req.body;
            const result = await twoFactor_service_1.twoFactorService.confirmAlternateMobile(userId, alternateMobile, code);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async removeAlternateMobile(req, res) {
        try {
            const userId = getAuthUserId(req);
            const result = await twoFactor_service_1.twoFactorService.removeAlternateMobile(userId);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async updatePreferences(req, res) {
        try {
            const userId = getAuthUserId(req);
            const result = await twoFactor_service_1.twoFactorService.updatePreferences(userId, req.body);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async getAvailableLoginMethods(req, res) {
        try {
            const { username } = req.body;
            if (!username) {
                res.status(400).json({ success: false, message: "Username is required" });
                return;
            }
            const data = await twoFactor_service_1.twoFactorService.getAvailableLoginMethods(username);
            res.status(200).json({ success: true, data });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async resendLoginOtp(req, res) {
        try {
            const { username, channel } = req.body;
            if (!username || !channel) {
                res.status(400).json({ success: false, message: "Username and channel are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.resendLoginOtp(username, channel);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async verifyCustomLoginFactor(req, res) {
        try {
            const { username, code, method } = req.body;
            if (!username || !code || !method) {
                res.status(400).json({ success: false, message: "Username, code, and method are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.verifyCustomLoginFactor(username, code, method);
            res.status(200).json({ success: true, data: result });
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async requestPasswordChangeOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { oldPassword, channel } = req.body;
            if (!oldPassword) {
                res.status(400).json({ success: false, message: "Current password is required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.requestPasswordChangeOtp(userId, oldPassword, channel);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async verifyPasswordChangeOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { code } = req.body;
            if (!code) {
                res.status(400).json({ success: false, message: "Verification code is required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.verifyPasswordChangeOtp(userId, code);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async finalizePasswordChange(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { oldPassword, newPassword } = req.body;
            if (!oldPassword || !newPassword) {
                res.status(400).json({ success: false, message: "Current and new password are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.finalizePasswordChange(userId, oldPassword, newPassword);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async requestAddAlternateAuthOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const result = await twoFactor_service_1.twoFactorService.requestAddAlternateAuthOtp(userId);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async verifyAddAlternateAuthOtp(req, res) {
        try {
            const userId = getAuthUserId(req);
            const { code } = req.body;
            if (!code) {
                res.status(400).json({ success: false, message: "Authorization code is required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.verifyAddAlternateAuthOtp(userId, code);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async requestForgotPasswordOtp(req, res) {
        try {
            const { username } = req.body;
            if (!username) {
                res.status(400).json({ success: false, message: "Username is required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.requestForgotPasswordOtp(username);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async verifyForgotPasswordOtp(req, res) {
        try {
            const { username, code } = req.body;
            if (!username || !code) {
                res.status(400).json({ success: false, message: "Username and verification code are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.verifyForgotPasswordOtp(username, code);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
    async finalizeForgotPassword(req, res) {
        try {
            const { username, resetToken, newPassword } = req.body;
            if (!username || !resetToken || !newPassword) {
                res.status(400).json({ success: false, message: "Username, reset token, and new password are required" });
                return;
            }
            const result = await twoFactor_service_1.twoFactorService.finalizeForgotPassword(username, resetToken, newPassword);
            res.status(200).json(result);
        }
        catch (err) {
            (0, error_middleware_1.handleControllerError)(res, err, 400);
        }
    }
}
exports.TwoFactorController = TwoFactorController;
exports.twoFactorController = new TwoFactorController();
