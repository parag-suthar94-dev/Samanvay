import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import { calculateHoursWorked, todayISO } from "@/lib/utils";

const SAME_DAY_ONLY_ERROR =
  "Self attendance is only allowed for today. For past or future dates, please submit an Attendance Regularization Request to Admin/Manager.";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ALLOWED_REG_STATUSES = new Set(["PRESENT", "HALF_DAY", "LATE"]);

function currentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
}

function serializeRegularizationRequest(r: {
  id: string;
  title: string;
  status: string;
  proposedDataJson: string;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}) {
  let proposedData: Record<string, unknown> = {};
  try {
    proposedData = JSON.parse(r.proposedDataJson || "{}");
  } catch {
    proposedData = {};
  }
  return {
    id: r.id,
    title: r.title,
    status: r.status,
    date: typeof proposedData.date === "string" ? proposedData.date : "",
    requestedStatus:
      typeof proposedData.status === "string" ? proposedData.status : "PRESENT",
    checkIn:
      typeof proposedData.checkIn === "string" ? proposedData.checkIn : null,
    checkOut:
      typeof proposedData.checkOut === "string" ? proposedData.checkOut : null,
    reason:
      typeof proposedData.reason === "string" ? proposedData.reason : "",
    reviewedBy: r.reviewedBy,
    reviewNote: r.reviewNote,
    reviewedAt: r.reviewedAt,
    createdAt: r.createdAt,
  };
}

export async function GET() {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayISO();

  const rawPendingRequests = await prisma.changeApprovalRequest.findMany({
    where: {
      requesterId: ctx.userId,
      module: "ATTENDANCE",
      actionType: "REGULARIZATION_REQUEST",
    },
    orderBy: [{ createdAt: "desc" }],
    take: 10,
    select: {
      id: true,
      title: true,
      status: true,
      proposedDataJson: true,
      reviewedBy: true,
      reviewNote: true,
      reviewedAt: true,
      createdAt: true,
    },
  });

  const pendingRequests = rawPendingRequests.map(serializeRegularizationRequest);

  if (!ctx.selfEmployeeId) {
    return NextResponse.json({
      today,
      linked: false,
      employee: null,
      todayRecord: null,
      recentRecords: [],
      pendingRequests,
    });
  }

  const [employee, todayRecord, recentRecords] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: ctx.selfEmployeeId },
      select: {
        id: true,
        name: true,
        empCode: true,
        department: true,
        shiftName: true,
      },
    }),
    prisma.attendanceRecord.findUnique({
      where: {
        employeeId_date: {
          employeeId: ctx.selfEmployeeId,
          date: today,
        },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        employeeId: ctx.selfEmployeeId,
      },
      orderBy: [{ date: "desc" }],
      take: 7,
    }),
  ]);

  if (!employee) {
    return NextResponse.json({
      today,
      linked: false,
      employee: null,
      todayRecord: null,
      recentRecords: [],
      pendingRequests,
    });
  }

  return NextResponse.json({
    today,
    linked: true,
    employee,
    todayRecord,
    recentRecords,
    pendingRequests,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ctx.selfEmployeeId) {
    return NextResponse.json(
      {
        error:
          "Your user account is not linked to an employee profile. Please contact Admin.",
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body.action || "")
      .trim()
      .toUpperCase();
    const today = todayISO();

    const employee = await prisma.employee.findUnique({
      where: { id: ctx.selfEmployeeId },
      select: {
        id: true,
        name: true,
        empCode: true,
        department: true,
        shiftName: true,
      },
    });

    if (!employee) {
      return NextResponse.json(
        { error: "Linked employee record not found." },
        { status: 404 }
      );
    }

    if (
      action === "CHECK_IN" ||
      action === "CHECK_OUT" ||
      action === "MARK_PRESENT"
    ) {
      const requestedDate =
        body.date !== undefined && body.date !== null
          ? String(body.date).trim()
          : "";
      if (requestedDate && requestedDate !== today) {
        return NextResponse.json(
          { error: SAME_DAY_ONLY_ERROR },
          { status: 400 }
        );
      }

      const nowHHMM = currentTimeHHMM();
      const existing = await prisma.attendanceRecord.findUnique({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: today,
          },
        },
      });

      if (action === "CHECK_IN" || action === "MARK_PRESENT") {
        const finalCheckIn = existing?.checkIn || nowHHMM;
        const finalCheckOut = existing?.checkOut ?? null;
        const hoursWorked = calculateHoursWorked(finalCheckIn, finalCheckOut);

        const record = await prisma.attendanceRecord.upsert({
          where: {
            employeeId_date: {
              employeeId: employee.id,
              date: today,
            },
          },
          update: {
            status: "PRESENT",
            checkIn: finalCheckIn,
            checkOut: finalCheckOut,
            hoursWorked,
            markedBy: ctx.userName,
          },
          create: {
            employeeId: employee.id,
            date: today,
            status: "PRESENT",
            checkIn: finalCheckIn,
            checkOut: finalCheckOut,
            hoursWorked,
            markedBy: ctx.userName,
          },
        });

        return NextResponse.json({
          ok: true,
          action,
          today,
          record,
        });
      }

      // action === "CHECK_OUT"
      const finalCheckIn = existing?.checkIn ?? null;
      const finalCheckOut = nowHHMM;
      const hoursWorked = calculateHoursWorked(finalCheckIn, finalCheckOut);

      const record = await prisma.attendanceRecord.upsert({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: today,
          },
        },
        update: {
          status: existing?.status || "PRESENT",
          checkIn: finalCheckIn,
          checkOut: finalCheckOut,
          hoursWorked,
          markedBy: ctx.userName,
        },
        create: {
          employeeId: employee.id,
          date: today,
          status: "PRESENT",
          checkIn: finalCheckIn,
          checkOut: finalCheckOut,
          hoursWorked,
          markedBy: ctx.userName,
        },
      });

      return NextResponse.json({
        ok: true,
        action: "CHECK_OUT",
        today,
        record,
      });
    }

    if (action === "REQUEST_REGULARIZATION") {
      const targetDate = String(body.date || "").trim();
      if (!DATE_RE.test(targetDate)) {
        return NextResponse.json(
          { error: "Please select a valid date (YYYY-MM-DD)." },
          { status: 400 }
        );
      }

      if (targetDate === today) {
        return NextResponse.json(
          {
            error:
              "For today's attendance, please use Check In / Check Out directly instead of a regularization request.",
          },
          { status: 400 }
        );
      }

      const reason = String(body.reason || "").trim();
      if (!reason) {
        return NextResponse.json(
          {
            error:
              "Please provide a reason for your attendance regularization request.",
          },
          { status: 400 }
        );
      }

      const rawCheckIn = String(body.checkIn || "").trim();
      const rawCheckOut = String(body.checkOut || "").trim();
      const finalCheckIn = rawCheckIn || "09:00";
      const finalCheckOut = rawCheckOut || "18:00";

      if (!TIME_RE.test(finalCheckIn) || !TIME_RE.test(finalCheckOut)) {
        return NextResponse.json(
          { error: "Check-in and check-out times must be in HH:MM format." },
          { status: 400 }
        );
      }

      const rawStatus = String(body.status || "PRESENT")
        .trim()
        .toUpperCase();
      const finalStatus = ALLOWED_REG_STATUSES.has(rawStatus)
        ? rawStatus
        : "PRESENT";

      const existing = await prisma.attendanceRecord.findUnique({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: targetDate,
          },
        },
      });

      const created = await createChangeApprovalRequest({
        ctx,
        module: "ATTENDANCE",
        actionType: "REGULARIZATION_REQUEST",
        targetId: existing?.id || employee.id,
        title: `Attendance Regularization — ${employee.name} (${targetDate})`,
        beforeData: existing
          ? {
              date: existing.date,
              status: existing.status,
              checkIn: existing.checkIn,
              checkOut: existing.checkOut,
              hoursWorked: existing.hoursWorked,
              notes: existing.notes,
            }
          : {},
        proposedData: {
          employeeId: employee.id,
          employeeName: employee.name,
          empCode: employee.empCode,
          date: targetDate,
          status: finalStatus,
          checkIn: finalCheckIn,
          checkOut: finalCheckOut,
          reason,
        },
      });

      return NextResponse.json(
        {
          ok: true,
          action: "REQUEST_REGULARIZATION",
          request: serializeRegularizationRequest(created),
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Invalid action. Expected CHECK_IN, CHECK_OUT, MARK_PRESENT, or REQUEST_REGULARIZATION.",
      },
      { status: 400 }
    );
  } catch (err) {
    console.error("Self check-in API error:", err);
    return NextResponse.json(
      { error: "Failed to process self-attendance action." },
      { status: 500 }
    );
  }
}
