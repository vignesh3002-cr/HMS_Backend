"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppointmentRepository = void 0;
const prisma_1 = __importDefault(require("../../config/prisma"));
const idGenerator_1 = require("../../utils/idGenerator");
const appointment_constants_1 = require("./appointment.constants");
const appointmentDetailInclude = {
    patient_bio_data: {
        select: {
            patient_id: true,
            patient_first_name: true,
            patient_middle_name: true,
            patient_last_name: true,
            patient_gender: true,
            patient_primary_mobile: true,
            patient_dob: true,
            patient_age: true,
            patient_blood_group: true,
            patient_photo_url: true
        }
    },
    employees: {
        select: {
            employee_id: true,
            first_name: true,
            middle_name: true,
            last_name: true,
            specialization: true,
            mobile_no: true
        }
    },
    branch: {
        select: {
            branch_id: true,
            branch_name: true,
            branch_area: true
        }
    },
    department_master: {
        select: {
            department_id: true,
            department_name: true
        }
    },
    doctor_schedule: {
        select: {
            schedule_id: true,
            day_of_week: true,
            shift_name: true,
            start_time: true,
            end_time: true,
            consultation_minutes: true
        }
    }
};
class AppointmentRepository {
    async findPatient(patientId) {
        return prisma_1.default.patient_bio_data.findUnique({
            where: { patient_id: patientId }
        });
    }
    async findEmployee(employeeId) {
        return prisma_1.default.employees.findUnique({
            where: { employee_id: employeeId },
            include: {
                user_table: {
                    select: { role_type: true, user_status: true }
                },
                doctor_profile: true
            }
        });
    }
    async findBranch(branchId) {
        return prisma_1.default.branch.findUnique({
            where: { branch_id: branchId }
        });
    }
    async findDepartment(departmentId) {
        return prisma_1.default.department_master.findUnique({
            where: { department_id: departmentId }
        });
    }
    async findDoctorBranchMapping(employeeId, branchId) {
        return prisma_1.default.user_branch_mapping.findFirst({
            where: {
                employee_id: employeeId,
                branch_id: branchId,
                status: 1
            }
        });
    }
    async findDoctorScheduleById(scheduleId) {
        try {
            const id = typeof scheduleId === "bigint" ? scheduleId : BigInt(scheduleId);
            return await prisma_1.default.doctor_schedule.findUnique({
                where: { schedule_id: id }
            });
        }
        catch {
            return null;
        }
    }
    // A doctor can have more than one active shift on the same day_of_week
    // (e.g. morning + evening), so this returns all of them, not just one.
    async findActiveDoctorSchedules(employeeId, branchId, dayOfWeek) {
        return prisma_1.default.doctor_schedule.findMany({
            where: {
                employee_id: employeeId,
                branch_id: branchId,
                day_of_week: dayOfWeek,
                is_active: true
            },
            orderBy: { start_time: "asc" }
        });
    }
    // A doctor's schedules across every branch they work at, used to compute
    // their total appointment slot capacity for a given day - not scoped to
    // any single branch, since a doctor's daily capacity is a property of
    // the doctor, not of whichever branch happens to be selected.
    async findActiveDoctorSchedulesForEmployee(employeeId, dayOfWeek) {
        return prisma_1.default.doctor_schedule.findMany({
            where: {
                employee_id: employeeId,
                day_of_week: dayOfWeek,
                is_active: true
            }
        });
    }
    async countBookedAppointmentsForEmployee(employeeId, appointmentDate) {
        return prisma_1.default.appointment_history.count({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES }
            }
        });
    }
    async countBookedAppointmentsForEmployeeInRange(employeeId, startDate, endDate) {
        return prisma_1.default.appointment_history.count({
            where: {
                employee_id: employeeId,
                appointment_date: { gte: startDate, lte: endDate },
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES }
            }
        });
    }
    // Distinct patients who have booked at least one appointment with this
    // doctor (optionally scoped to a branch). groupBy on patient_id collapses
    // repeat visits so each patient is counted only once.
    async countDistinctPatientsForEmployee(employeeId, branchId) {
        const groups = await prisma_1.default.appointment_history.groupBy({
            by: ["patient_id"],
            where: {
                employee_id: employeeId,
                ...(branchId ? { branch_id: branchId } : {})
            },
            _count: { patient_id: true }
        });
        return groups.length;
    }
    async findBookedAppointmentTimes(employeeId, appointmentDate) {
        const appointments = await prisma_1.default.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES }
            },
            select: { appointment_time: true }
        });
        return appointments.map((appointment) => appointment.appointment_time);
    }
    // Serializes concurrent bookings against the same schedule so two
    // requests can never read the same MAX(token_number) and both insert it.
    async lockDoctorSchedule(tx, scheduleId) {
        await tx.$queryRaw `SELECT schedule_id FROM doctor_schedule WHERE schedule_id = ${scheduleId} FOR UPDATE`;
    }
    async findDuplicateAppointment(employeeId, appointmentDate, appointmentTime, excludeAppointmentId) {
        return prisma_1.default.appointment_history.findFirst({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                appointment_time: appointmentTime,
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId
                    ? { appointment_id: { not: excludeAppointmentId } }
                    : {})
            }
        });
    }
    async generateAppointmentNumber(tx) {
        return (0, idGenerator_1.generateId)(tx, "APPOINTMENT");
    }
    async findBookedAppointmentsForDate(employeeId, appointmentDate) {
        return prisma_1.default.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES }
            },
            select: {
                appointment_id: true,
                appointment_date: true,
                appointment_time: true,
                duration_minutes: true,
                token_number: true,
                status: true
            },
            orderBy: {
                appointment_time: "asc"
            }
        });
    }
    async findBookedAppointmentsForDateTx(tx, employeeId, appointmentDate) {
        return tx.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES }
            },
            select: {
                appointment_id: true,
                appointment_date: true,
                appointment_time: true,
                duration_minutes: true,
                token_number: true,
                status: true
            },
            orderBy: {
                appointment_time: "asc"
            }
        });
    }
    async getBookedDurationForHour(tx, employeeId, appointmentDate, hourStart, hourEnd, excludeAppointmentId) {
        const appointments = await tx.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                appointment_time: {
                    gte: hourStart,
                    lt: hourEnd
                },
                status: { notIn: appointment_constants_1.NON_BLOCKING_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId ? { appointment_id: { not: excludeAppointmentId } } : {})
            },
            select: { duration_minutes: true }
        });
        return appointments.reduce((sum, a) => sum + (a.duration_minutes ?? 10), 0);
    }
    // Must run after lockDoctorSchedule() inside the same transaction.
    async generateTokenNumber(tx, scheduleId, appointmentDate, employeeId) {
        const whereClause = employeeId
            ? { employee_id: employeeId, appointment_date: appointmentDate }
            : { schedule_id: scheduleId, appointment_date: appointmentDate };
        const existing = await tx.appointment_history.findMany({
            where: whereClause,
            select: { token_number: true }
        });
        let maxToken = 0;
        for (const row of existing) {
            if (!row.token_number)
                continue;
            const match = String(row.token_number).match(/^(\d+)/);
            if (match) {
                const parsed = parseInt(match[1], 10);
                if (!Number.isNaN(parsed) && parsed > maxToken) {
                    maxToken = parsed;
                }
            }
        }
        return String(maxToken + 1);
    }
    async createAppointment(tx, data) {
        return tx.appointment_history.create({ data });
    }
    async updateAppointment(tx, appointmentId, data) {
        return tx.appointment_history.update({
            where: { appointment_id: appointmentId },
            data
        });
    }
    async updateAppointmentStatus(appointmentId, status, cancelReason, cancelledBy, client = prisma_1.default) {
        return client.appointment_history.update({
            where: { appointment_id: appointmentId },
            data: {
                status,
                cancel_reason: cancelReason,
                ...(status === appointment_constants_1.APPOINTMENT_STATUS.CANCELLED
                    ? {
                        cancelled_at: new Date(),
                        cancelled_by: cancelledBy ?? null,
                        notification_status: "NOT_REQUIRED"
                    }
                    : {})
            },
            include: appointmentDetailInclude
        });
    }
    async getAppointmentByNumber(appointmentId) {
        return prisma_1.default.appointment_history.findUnique({
            where: { appointment_id: appointmentId },
            include: appointmentDetailInclude
        });
    }
    async findOpenRescheduleQueueEntries(tx, appointmentId) {
        return tx.appointment_reschedule_queue.findMany({
            where: {
                appointment_id: appointmentId,
                status: { in: ["PENDING", "ASSIGNED"] }
            },
            orderBy: { created_at: "desc" }
        });
    }
    async closeRescheduleQueueEntry(tx, queueId, performedBy) {
        await tx.appointment_reschedule_queue.update({
            where: { queue_id: queueId },
            data: {
                status: "CONFIRMED",
                updated_at: new Date()
            }
        });
        await tx.appointment_reschedule_action_log.create({
            data: {
                queue_id: queueId,
                action: "CONFIRMED",
                performed_by: performedBy,
                notes: "Appointment updated directly via the edit appointment form"
            }
        });
    }
    async getAppointments(query) {
        const { branchId, employeeId, patientId, status, date, dateFrom, dateTo, sortBy = "appointment_date", sortOrder = "desc", page = 1, limit = 10 } = query;
        const where = {};
        if (branchId)
            where.branch_id = branchId;
        if (employeeId)
            where.employee_id = employeeId;
        if (patientId)
            where.patient_id = patientId;
        if (status)
            where.status = status;
        if (date) {
            where.appointment_date = parseDate(date);
        }
        else if (dateFrom || dateTo) {
            where.appointment_date = {
                ...(dateFrom ? { gte: parseDate(dateFrom) } : {}),
                ...(dateTo ? { lte: parseDate(dateTo) } : {})
            };
        }
        const orderBy = sortBy === "created_at"
            ? { created_at: sortOrder }
            : sortBy === "token_number"
                ? { token_number: sortOrder }
                : sortBy === "status"
                    ? { status: sortOrder }
                    : [
                        { appointment_date: sortOrder },
                        { appointment_time: "asc" },
                        { token_number: "asc" },
                    ];
        const [appointments, total] = await Promise.all([
            prisma_1.default.appointment_history.findMany({
                where,
                include: appointmentDetailInclude,
                orderBy,
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma_1.default.appointment_history.count({ where })
        ]);
        return {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            appointments
        };
    }
}
exports.AppointmentRepository = AppointmentRepository;
function parseDate(date) {
    return new Date(date);
}
