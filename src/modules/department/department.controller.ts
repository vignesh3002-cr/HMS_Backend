import { handleControllerError } from "../../middleware/error.middleware";
import { Request, Response } from "express";
import { DepartmentService } from "./department.services";

const departmentService = new DepartmentService();

export class DepartmentController {

    async getAllDepartments(req: Request, res: Response) {
        try {
            const departments = await departmentService.getAllDepartments();

            return res.status(200).json({
                success: true,
                data: departments
            });

        } catch (error: any) {
            return handleControllerError(res, error, 400);
        }
    }

    async createDepartment(req: Request, res: Response) {
        try {
            const department = await departmentService.createDepartment(req.body);

            return res.status(201).json({
                success: true,
                data: department
            });

        } catch (error: any) {
            return handleControllerError(res, error, 400);
        }
    }

}