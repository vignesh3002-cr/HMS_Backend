import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma";
import { generateId } from "../../utils/idGenerator";
import { GetAppointmentsQuery } from "./appointment.types";
import { NON_BLOCKING_APPOINTMENT_STATUSES, APPOINTMENT_STATUS } from "./appointment.constants";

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
} satisfies Prisma.appointment_historyInclude;

export class AppointmentRepository {

    async findPatient(patientId: string) {

        return prisma.patient_bio_data.findUnique({
            where: { patient_id: patientId }
        });

    }

    async findEmployee(employeeId: string) {

        return prisma.employees.findUnique({

            where: { employee_id: employeeId },

            include: {
                user_table: {
                    select: { role_type: true, user_status: true }
                },
                doctor_profile: true
            }

        });

    }

    async findBranch(branchId: string) {

        return prisma.branch.findUnique({
            where: { branch_id: branchId }
        });

    }

    async findDepartment(departmentId: string) {

        return prisma.department_master.findUnique({
            where: { department_id: departmentId }
        });

    }

    async findDoctorBranchMapping(employeeId: string, branchId: string) {

        return prisma.user_branch_mapping.findFirst({
            where: {
                employee_id: employeeId,
                branch_id: branchId,
                status: 1
            }
        });

    }

    async findDoctorScheduleById(scheduleId: string | number | bigint) {
        try {
            const id = typeof scheduleId === "bigint" ? scheduleId : BigInt(scheduleId);
            return await prisma.doctor_schedule.findUnique({
                where: { schedule_id: id }
            });
        } catch {
            return null;
        }
    }

    // A doctor can have more than one active shift on the same day_of_week
    // (e.g. morning + evening), so this returns all of them, not just one.
    async findActiveDoctorSchedules(
        employeeId: string,
        branchId: string,
        dayOfWeek: string
    ) {

        return prisma.doctor_schedule.findMany({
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
    async findActiveDoctorSchedulesForEmployee(
        employeeId: string,
        dayOfWeek: string
    ) {

        return prisma.doctor_schedule.findMany({
            where: {
                employee_id: employeeId,
                day_of_week: dayOfWeek,
                is_active: true
            }
        });

    }

    async countBookedAppointmentsForEmployee(
        employeeId: string,
        appointmentDate: Date
    ) {

        return prisma.appointment_history.count({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES }
            }
        });

    }

    async countBookedAppointmentsForEmployeeInRange(
        employeeId: string,
        startDate: Date,
        endDate: Date
    ) {

        return prisma.appointment_history.count({
            where: {
                employee_id: employeeId,
                appointment_date: { gte: startDate, lte: endDate },
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES }
            }
        });

    }

    // Distinct patients who have booked at least one appointment with this
    // doctor (optionally scoped to a branch). groupBy on patient_id collapses
    // repeat visits so each patient is counted only once.
    async countDistinctPatientsForEmployee(
        employeeId: string,
        branchId?: string | null
    ) {

        const groups = await prisma.appointment_history.groupBy({
            by: ["patient_id"],
            where: {
                employee_id: employeeId,
                ...(branchId ? { branch_id: branchId } : {})
            },
            _count: { patient_id: true }
        });

        return groups.length;

    }

    async findBookedAppointmentTimes(
        employeeId: string,
        appointmentDate: Date
    ) {

        const appointments = await prisma.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES }
            },
            select: { appointment_time: true }
        });

        return appointments.map((appointment) => appointment.appointment_time);

    }

    // Serializes concurrent bookings against the same schedule so two
    // requests can never read the same MAX(token_number) and both insert it.
    async lockDoctorSchedule(
        tx: Prisma.TransactionClient,
        scheduleId: bigint
    ) {

        await tx.$queryRaw`SELECT schedule_id FROM doctor_schedule WHERE schedule_id = ${scheduleId} FOR UPDATE`;

    }

    async findDuplicateAppointment(
        employeeId: string,
        appointmentDate: Date,
        appointmentTime: Date,
        excludeAppointmentId?: string
    ) {

        return prisma.appointment_history.findFirst({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                appointment_time: appointmentTime,
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId
                    ? { appointment_id: { not: excludeAppointmentId } }
                    : {})
            }
        });

    }

    async generateAppointmentNumber(tx: Prisma.TransactionClient) {

        return generateId(tx, "APPOINTMENT");

    }

    async findBookedAppointmentsForDate(
        employeeId: string,
        appointmentDate: Date
    ) {
        return prisma.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES }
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

    async findBookedAppointmentsForDateTx(
        tx: Prisma.TransactionClient,
        employeeId: string,
        appointmentDate: Date
    ) {
        return tx.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES }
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

    async getBookedDurationForHour(
        tx: Prisma.TransactionClient,
        employeeId: string,
        appointmentDate: Date,
        hourStart: Date,
        hourEnd: Date,
        excludeAppointmentId?: string
    ): Promise<number> {
        const appointments = await tx.appointment_history.findMany({
            where: {
                employee_id: employeeId,
                appointment_date: appointmentDate,
                appointment_time: {
                    gte: hourStart,
                    lt: hourEnd
                },
                status: { notIn: NON_BLOCKING_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId ? { appointment_id: { not: excludeAppointmentId } } : {})
            },
            select: { duration_minutes: true }
        });
        return appointments.reduce((sum, a) => sum + (a.duration_minutes ?? 10), 0);
    }

    // Must run after lockDoctorSchedule() inside the same transaction.
    async generateTokenNumber(
        tx: Prisma.TransactionClient,
        scheduleId: bigint,
        appointmentDate: Date,
        employeeId?: string | null
    ): Promise<string> {
        const whereClause: Prisma.appointment_historyWhereInput = employeeId
            ? { employee_id: employeeId, appointment_date: appointmentDate }
            : { schedule_id: scheduleId, appointment_date: appointmentDate };

        const existing = await tx.appointment_history.findMany({
            where: whereClause,
            select: { token_number: true }
        });

        let maxToken = 0;
        for (const row of existing) {
            if (!row.token_number) continue;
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

    async createAppointment(
        tx: Prisma.TransactionClient,
        data: Prisma.appointment_historyUncheckedCreateInput
    ) {

        return tx.appointment_history.create({ data });

    }

    async updateAppointment(
        tx: Prisma.TransactionClient,
        appointmentId: string,
        data: Prisma.appointment_historyUncheckedUpdateInput
    ) {

        return tx.appointment_history.update({
            where: { appointment_id: appointmentId },
            data
        });

    }

    async updateAppointmentStatus(
        appointmentId: string,
        status: string,
        cancelReason?: string,
        cancelledBy?: string | null,
        client: Prisma.TransactionClient = prisma
    ) {

        return client.appointment_history.update({
            where: { appointment_id: appointmentId },
            data: {
                status,
                cancel_reason: cancelReason,
                ...(status === APPOINTMENT_STATUS.CANCELLED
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

    async getAppointmentByNumber(appointmentId: string) {

        return prisma.appointment_history.findUnique({
            where: { appointment_id: appointmentId },
            include: appointmentDetailInclude
        });

    }

    async findOpenRescheduleQueueEntries(tx: Prisma.TransactionClient, appointmentId: string) {

        return tx.appointment_reschedule_queue.findMany({
            where: {
                appointment_id: appointmentId,
                status: { in: ["PENDING", "ASSIGNED"] }
            },
            orderBy: { created_at: "desc" }
        });

    }

    async closeRescheduleQueueEntry(
        tx: Prisma.TransactionClient,
        queueId: string,
        performedBy: string
    ) {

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

    async getAppointments(query: GetAppointmentsQuery) {

        const {
            branchId,
            employeeId,
            patientId,
            status,
            date,
            dateFrom,
            dateTo,
            sortBy = "appointment_date",
            sortOrder = "desc",
            page = 1,
            limit = 10
        } = query;

        const where: Prisma.appointment_historyWhereInput = {};

        if (branchId) where.branch_id = branchId;
        if (employeeId) where.employee_id = employeeId;
        if (patientId) where.patient_id = patientId;
        if (status) where.status = status;

        if (date) {

            where.appointment_date = parseDate(date);

        } else if (dateFrom || dateTo) {

            where.appointment_date = {
                ...(dateFrom ? { gte: parseDate(dateFrom) } : {}),
                ...(dateTo ? { lte: parseDate(dateTo) } : {})
            };

        }

        const orderBy: Prisma.appointment_historyOrderByWithRelationInput | Prisma.appointment_historyOrderByWithRelationInput[] =
            sortBy === "created_at"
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

            prisma.appointment_history.findMany({
                where,
                include: appointmentDetailInclude,
                orderBy,
                skip: (page - 1) * limit,
                take: limit
            }),

            prisma.appointment_history.count({ where })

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

function parseDate(date: string): Date {
    return new Date(date);
}
