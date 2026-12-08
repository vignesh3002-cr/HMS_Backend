import { handleControllerError } from "../../../middleware/error.middleware";
import { Request, Response } from "express";
import { UserService } from "./user.service";

const userService = new UserService();

export class UserController {

    async createBranchAdmin(
        req: Request,
        res: Response
    ) {

        try {

            const result = await userService.createBranchAdmin(
                req.body,
                (req as any).user?.id
            );

            return res.status(201).json({
                success: true,
                message: result.message,
                data: result.user
            });

        } catch (error: any) {

            return handleControllerError(res, error, 400);

        }

    }

}