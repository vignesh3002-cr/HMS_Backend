export interface CreateAppointmentDTO {

    patient_id: string;

    employee_id?: string; // doctor (required for OPD & Lab Visit)

    branch_id: string;

    department_id?: string;

    appointment_date: string; // YYYY-MM-DD

    appointment_time: string; // HH:mm (or window start time)

    reason_for_visit?: string;

    referred_by?: string;

    booking_source?: string;

    patient_type?: string;

    patient_visit_type?: string;

    duration_minutes?: number;

    schedule_id?: string;

    ipd_payment_mode?: string;

    expected_stay_days?: number;

    advance_amount?: number;

    provisional_diagnosis?: string;

}

export interface UpdateAppointmentDTO {

    employee_id?: string;

    branch_id?: string;

    department_id?: string;

    appointment_date?: string;

    appointment_time?: string;

    reason_for_visit?: string;

    referred_by?: string;

    patient_type?: string;

    patient_visit_type?: string;

    duration_minutes?: number;

    schedule_id?: string;

}

export interface UpdateAppointmentStatusDTO {

    status: string;
}

export interface GetAppointmentsQuery {

    branchId?: string;

    employeeId?: string;

    patientId?: string;

    status?: string;


    excludeStatuses?: string[];

    date?: string;

    dateFrom?: string;

    dateTo?: string;

    sortBy?: "appointment_date" | "created_at" | "token_number" | "status";

    sortOrder?: "asc" | "desc";

    page?: number;

    limit?: number;

    viewMode?: string;

}

export interface UpdateChemoFitnessDTO {

    fitness: "FIT" | "UNFIT" | "PENDING";

    reason?: string;

    notes?: string;

    evaluatedBy?: string;

}
