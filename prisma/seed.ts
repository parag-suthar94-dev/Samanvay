import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Stock & Attendance database...");

  const adminHash = await bcrypt.hash("admin123", 10);
  const managerHash = await bcrypt.hash("manager123", 10);
  const empHash = await bcrypt.hash("emp123", 10);
  const accountHash = await bcrypt.hash("account123", 10);

  await prisma.user.upsert({
    where: { email: "admin@office.com" },
    update: {},
    create: {
      name: "Office Admin",
      email: "admin@office.com",
      passwordHash: adminHash,
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "manager@office.com" },
    update: {},
    create: {
      name: "Operations Manager",
      email: "manager@office.com",
      passwordHash: managerHash,
      role: "MANAGER",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "employee@office.com" },
    update: {},
    create: {
      name: "Aarav Sharma",
      email: "employee@office.com",
      passwordHash: empHash,
      role: "EMPLOYEE",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "account@office.com" },
    update: {},
    create: {
      name: "Accounts & External Billing",
      email: "account@office.com",
      passwordHash: accountHash,
      role: "ACCOUNTANT",
      status: "ACTIVE",
    },
  });

  // Attendance Policy (Weekly Working Days & Salary Divisor)
  await prisma.attendancePolicy.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      workingDays: "1,2,3,4,5,6", // Mon - Sat
      salaryDivisorMode: "CALENDAR_30",
    },
  });

  // Yearly Holidays
  const year = new Date().getFullYear();
  const sampleHolidays = [
    { date: `${year}-01-26`, name: "Republic Day", type: "PUBLIC", notes: "National Holiday" },
    { date: `${year}-03-14`, name: "Holi Festival", type: "PUBLIC", notes: "Festival Holiday" },
    { date: `${year}-08-15`, name: "Independence Day", type: "PUBLIC", notes: "National Holiday" },
    { date: `${year}-10-02`, name: "Gandhi Jayanti", type: "PUBLIC", notes: "National Holiday" },
    { date: `${year}-11-08`, name: "Diwali / Deepavali", type: "PUBLIC", notes: "Festival Holiday" },
    { date: `${year}-12-25`, name: "Christmas Day", type: "PUBLIC", notes: "Public Holiday" },
  ];
  for (const h of sampleHolidays) {
    await prisma.holiday.upsert({
      where: { date: h.date },
      update: {},
      create: h,
    });
  }

  // Default Stock Categories
  const categoriesData = [
    { name: "Pantry Stock", slug: "pantry-stock", color: "amber", isSystem: true, sortOrder: 1 },
    { name: "Stationery Stock", slug: "stationery-stock", color: "blue", isSystem: true, sortOrder: 2 },
    { name: "Housekeeping Stock", slug: "housekeeping-stock", color: "emerald", isSystem: true, sortOrder: 3 },
    { name: "Printing Stock", slug: "printing-stock", color: "violet", isSystem: true, sortOrder: 4 },
  ];

  const categoryMap: Record<string, string> = {};
  for (const cat of categoriesData) {
    const created = await prisma.stockCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, color: cat.color, sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap[cat.slug] = created.id;
  }

  const existingItems = await prisma.stockItem.count();
  if (existingItems === 0) {
    const sampleItems = [
      { sku: "PNT-001", name: "Roasted Coffee Beans (Arabica)", categoryId: categoryMap["pantry-stock"], quantity: 14, unit: "kg", minThreshold: 5, unitCost: 850, location: "Main Pantry Cabinet A", supplier: "Blue Tokai Wholesale" },
      { sku: "PNT-002", name: "Assorted Green & Masala Tea Bags", categoryId: categoryMap["pantry-stock"], quantity: 4, unit: "boxes", minThreshold: 6, unitCost: 320, location: "Main Pantry Cabinet A", supplier: "Metro Cash & Carry" },
      { sku: "PNT-003", name: "Paper Coffee Cups (200ml)", categoryId: categoryMap["pantry-stock"], quantity: 35, unit: "packs", minThreshold: 10, unitCost: 95, location: "Pantry Store Room", supplier: "EcoPack Supplies" },
      { sku: "PNT-004", name: "20L Drinking Water Cans", categoryId: categoryMap["pantry-stock"], quantity: 12, unit: "cans", minThreshold: 8, unitCost: 75, location: "Utility Area", supplier: "Bisleri Corporate" },
      { sku: "PNT-005", name: "Sugar & Sweetener Sachets", categoryId: categoryMap["pantry-stock"], quantity: 0, unit: "boxes", minThreshold: 3, unitCost: 240, location: "Main Pantry Cabinet B", supplier: "Metro Cash & Carry" },
      { sku: "STN-001", name: "Ballpoint Pens (Blue & Black)", categoryId: categoryMap["stationery-stock"], quantity: 24, unit: "boxes", minThreshold: 5, unitCost: 150, location: "Admin Locker 1", supplier: "Classmate Office" },
      { sku: "STN-002", name: "Spiral Notebooks (A5 Ruled)", categoryId: categoryMap["stationery-stock"], quantity: 42, unit: "pcs", minThreshold: 15, unitCost: 85, location: "Admin Locker 1", supplier: "Classmate Office" },
      { sku: "STN-003", name: "Sticky Notes (3x3 Neon Pack)", categoryId: categoryMap["stationery-stock"], quantity: 3, unit: "packs", minThreshold: 8, unitCost: 180, location: "Admin Locker 2", supplier: "3M Post-it" },
      { sku: "STN-004", name: "Whiteboard Markers & Duster Set", categoryId: categoryMap["stationery-stock"], quantity: 11, unit: "sets", minThreshold: 4, unitCost: 220, location: "Meeting Room Drawer", supplier: "Camlin Kokuyo" },
      { sku: "HSK-001", name: "Disinfectant Floor Cleaner (5L)", categoryId: categoryMap["housekeeping-stock"], quantity: 8, unit: "cans", minThreshold: 3, unitCost: 540, location: "Janitor Closet", supplier: "Lizol Pro" },
      { sku: "HSK-002", name: "Liquid Handwash Refill Pouches", categoryId: categoryMap["housekeeping-stock"], quantity: 2, unit: "packs", minThreshold: 5, unitCost: 210, location: "Janitor Closet", supplier: "Dettol Institutional" },
      { sku: "HSK-003", name: "Paper Tissue & M-Fold Towels", categoryId: categoryMap["housekeeping-stock"], quantity: 28, unit: "packs", minThreshold: 10, unitCost: 110, location: "Washroom Storage", supplier: "Origami Pro" },
      { sku: "HSK-004", name: "Biodegradable Garbage Bags (Large)", categoryId: categoryMap["housekeeping-stock"], quantity: 16, unit: "rolls", minThreshold: 6, unitCost: 145, location: "Janitor Closet", supplier: "EcoClean" },
      { sku: "PRT-001", name: "A4 Copier Paper (75 GSM, 500 Sheets)", categoryId: categoryMap["printing-stock"], quantity: 32, unit: "reams", minThreshold: 10, unitCost: 295, location: "Print Bay Shelf 1", supplier: "JK Copier" },
      { sku: "PRT-002", name: "Laser Printer Black Toner (88A)", categoryId: categoryMap["printing-stock"], quantity: 1, unit: "pcs", minThreshold: 3, unitCost: 2450, location: "Print Bay Locked Drawer", supplier: "HP Enterprise" },
      { sku: "PRT-003", name: "Color Inkjet Cartridge Set (CMYK)", categoryId: categoryMap["printing-stock"], quantity: 5, unit: "sets", minThreshold: 2, unitCost: 1850, location: "Print Bay Locked Drawer", supplier: "Epson Business" },
      { sku: "PRT-004", name: "Company Letterhead Envelopes (DL)", categoryId: categoryMap["printing-stock"], quantity: 6, unit: "boxes", minThreshold: 2, unitCost: 420, location: "Print Bay Shelf 2", supplier: "Printo Corporate" },
    ];

    for (const itemData of sampleItems) {
      const createdItem = await prisma.stockItem.create({ data: itemData });
      if (itemData.quantity > 0) {
        await prisma.stockTransaction.create({
          data: {
            itemId: createdItem.id,
            type: "IN",
            quantity: itemData.quantity,
            previousQty: 0,
            newQty: itemData.quantity,
            reason: "Initial Opening Stock",
            performedBy: "Office Admin",
          },
        });
      }
    }
  }

  // Backfill realistic monthly salaries & payslip details on existing employees
  const empSalaryDetails: Record<
    string,
    { salary: number; bank: string; acc: string; pan: string; pf: number }
  > = {
    "EMP-101": { salary: 52000, bank: "HDFC Bank", acc: "501004829101", pan: "ABCDE1234F", pf: 1800 },
    "EMP-102": { salary: 48000, bank: "ICICI Bank", acc: "000401582912", pan: "BCDEF2345G", pf: 1800 },
    "EMP-103": { salary: 42000, bank: "SBI", acc: "30984127651", pan: "CDEFG3456H", pf: 1800 },
    "EMP-104": { salary: 39000, bank: "Axis Bank", acc: "918010045231", pan: "DEFGH4567J", pf: 1800 },
    "EMP-105": { salary: 35000, bank: "Kotak Bank", acc: "7411892301", pan: "EFGHI5678K", pf: 1500 },
    "EMP-106": { salary: 45000, bank: "HDFC Bank", acc: "501009912340", pan: "FGHIJ6789L", pf: 1800 },
  };
  for (const [code, info] of Object.entries(empSalaryDetails)) {
    const basic = Math.round(info.salary * 0.5);
    const hra = Math.round(info.salary * 0.3);
    const special = info.salary - basic - hra;
    await prisma.employee.updateMany({
      where: { empCode: code },
      data: {
        monthlySalary: info.salary,
        basicSalary: basic,
        hraSalary: hra,
        specialAllowance: special,
        pfDeduction: info.pf,
        ptDeduction: 200,
        bankName: info.bank,
        bankAccountNo: info.acc,
        panNumber: info.pan,
        freeLeaveQuota: 12,
      },
    });
  }

  console.log("Database seed completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
