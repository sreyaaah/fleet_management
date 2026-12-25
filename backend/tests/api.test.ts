import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/utils/crypto';

const app = createApp();

const TEST_OWNER_MOBILE = '9000000001';
const TEST_DRIVER_MOBILE = '9000000002';
const TEST_OTHER_DRIVER_MOBILE = '9000000003';
const TEST_RATE_LIMIT_MOBILE = '9000000004';

let ownerUserId = 0;
let ownerId = 0;
let driverUserId = 0;
let driverId = 0;
let otherDriverUserId = 0;
let otherDriverId = 0;
let rateLimitUserId = 0;

let ownerToken = '';
let driverToken = '';
let otherDriverToken = '';

let vehicle1Id = 0;
let vehicle2Id = 0;
let trip1Id = 0;
let trip2Id = 0;
let pendingExpenseId = 0;
let approvedExpenseId = 0;
let loanId = 0;
let firstEmiId = 0;
const uploadedTestFiles: string[] = [];

const cleanupTestUsers = async () => {
  const users = await prisma.user.findMany({
    where: {
      mobileNumber: {
        in: [
          TEST_OWNER_MOBILE,
          TEST_DRIVER_MOBILE,
          TEST_OTHER_DRIVER_MOBILE,
          TEST_RATE_LIMIT_MOBILE,
        ],
      },
    },
    include: { owner: true, driver: true },
  });

  const ownerIds = users.map((u) => u.owner?.id).filter((id): id is number => Boolean(id));
  const userIds = users.map((u) => u.id);

  if (ownerIds.length > 0) {
    await prisma.tripIncome.deleteMany({ where: { trip: { vehicle: { ownerId: { in: ownerIds } } } } });
    await prisma.expenseApproval.deleteMany({
      where: { tripExpense: { vehicle: { ownerId: { in: ownerIds } } } },
    });
    await prisma.tripExpense.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.fuelRecord.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.trip.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.emiPayment.deleteMany({ where: { loan: { vehicle: { ownerId: { in: ownerIds } } } } });
    await prisma.loan.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.serviceRecord.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.maintenanceRecord.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.insurance.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.permit.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.document.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.tyre.deleteMany({ where: { vehicle: { ownerId: { in: ownerIds } } } });
    await prisma.vehicleDriverAssignment.deleteMany({
      where: { vehicle: { ownerId: { in: ownerIds } } },
    });
    await prisma.vehicle.deleteMany({ where: { ownerId: { in: ownerIds } } });
    await prisma.customer.deleteMany({ where: { ownerId: { in: ownerIds } } });
    await prisma.vendor.deleteMany({ where: { ownerId: { in: ownerIds } } });
  }

  if (userIds.length > 0) {
    await prisma.activityLog.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.otpCode.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
};

beforeAll(async () => {
  await cleanupTestUsers();
  const pwHash = await hashPassword('Test@1234');

  const ownerUser = await prisma.user.create({
    data: {
      mobileNumber: TEST_OWNER_MOBILE,
      passwordHash: pwHash,
      role: 'OWNER',
      status: 'ACTIVE',
      owner: { create: { businessName: 'Test Fleet Co' } },
    },
    include: { owner: true },
  });
  ownerUserId = ownerUser.id;
  ownerId = ownerUser.owner!.id;

  const driverUser = await prisma.user.create({
    data: {
      mobileNumber: TEST_DRIVER_MOBILE,
      passwordHash: pwHash,
      role: 'DRIVER',
      status: 'ACTIVE',
      driver: { create: { ownerId, name: 'Test Driver 1', licenseNumber: 'DL01' } },
    },
    include: { driver: true },
  });
  driverUserId = driverUser.id;
  driverId = driverUser.driver!.id;

  const otherDriverUser = await prisma.user.create({
    data: {
      mobileNumber: TEST_OTHER_DRIVER_MOBILE,
      passwordHash: pwHash,
      role: 'DRIVER',
      status: 'ACTIVE',
      driver: { create: { ownerId, name: 'Test Driver 2', licenseNumber: 'DL02' } },
    },
    include: { driver: true },
  });
  otherDriverUserId = otherDriverUser.id;
  otherDriverId = otherDriverUser.driver!.id;

  const rateUser = await prisma.user.create({
    data: {
      mobileNumber: TEST_RATE_LIMIT_MOBILE,
      passwordHash: pwHash,
      role: 'DRIVER',
      status: 'ACTIVE',
      driver: { create: { ownerId, name: 'Rate Limit Driver' } },
    },
  });
  rateLimitUserId = rateUser.id;
});

afterAll(async () => {
  await cleanupTestUsers();
  for (const fileUrl of uploadedTestFiles) {
    const rel = fileUrl.replace('/api/v1/files/', '');
    const fullPath = path.join(env.uploadDir, rel);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }
  await prisma.$disconnect();
});

describe('Fleet Management Backend API & Business Rules (TC-01 to TC-12)', () => {
  it('authenticates Owner and Drivers via password and OTP + token refresh/logout', async () => {
    const ownerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile_number: TEST_OWNER_MOBILE, password: 'Test@1234' });
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.role).toBe('OWNER');
    ownerToken = ownerRes.body.access_token;

    // OTP login flow for Driver 1
    const otpReq = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile_number: TEST_DRIVER_MOBILE });
    expect(otpReq.status).toBe(200);
    expect(otpReq.body.otp_sent).toBe(true);
    expect(otpReq.body.dev_otp).toHaveLength(6);

    const otpVerify = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ mobile_number: TEST_DRIVER_MOBILE, otp: otpReq.body.dev_otp });
    expect(otpVerify.status).toBe(200);
    expect(otpVerify.body.role).toBe('DRIVER');
    driverToken = otpVerify.body.access_token;

    // Refresh + logout check
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: otpVerify.body.refresh_token });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.access_token).toBeTruthy();

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshRes.body.access_token}`)
      .send({ refresh_token: refreshRes.body.refresh_token });
    expect(logoutRes.status).toBe(200);

    const reusedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: refreshRes.body.refresh_token });
    expect(reusedRefresh.status).toBe(401);

    const otherDriverLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ mobile_number: TEST_OTHER_DRIVER_MOBILE, password: 'Test@1234' });
    expect(otherDriverLogin.status).toBe(200);
    otherDriverToken = otherDriverLogin.body.access_token;
  });

  it('Owner sets up vehicles and assigns drivers', async () => {
    const v1 = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        registration_number: 'KA01TEST01',
        type: 'Truck',
        manufacturer: 'Tata',
        model: 'Prima',
        current_odometer: 10000,
        driver_id: driverId,
      });
    expect(v1.status).toBe(201);
    vehicle1Id = v1.body.id;

    const v2 = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        registration_number: 'KA01TEST02',
        type: 'Tempo',
        manufacturer: 'Eicher',
        model: 'Pro 2049',
        current_odometer: 5000,
        driver_id: otherDriverId,
      });
    expect(v2.status).toBe(201);
    vehicle2Id = v2.body.id;

    const meVehicle = await request(app)
      .get('/api/v1/drivers/me/vehicle')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(meVehicle.status).toBe(200);
    expect(meVehicle.body.id).toBe(vehicle1Id);
  });

  it('TC-01: Driver calling Owner-only endpoint (GET /loans, GET /expenses) returns 403 Forbidden', async () => {
    const loansRes = await request(app)
      .get('/api/v1/loans')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(loansRes.status).toBe(403);

    const expensesRes = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(expensesRes.status).toBe(403);
  });

  it('Driver starts trip, records income and expenses; TC-02 blocks unassigned trip access', async () => {
    const t1 = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        starting_km: 10100,
        from_location: 'Chennai',
        to_location: 'Bengaluru',
      });
    expect(t1.status).toBe(201);
    trip1Id = t1.body.id;

    const t2 = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${otherDriverToken}`)
      .send({
        starting_km: 5050,
        from_location: 'Pune',
        to_location: 'Mumbai',
      });
    expect(t2.status).toBe(201);
    trip2Id = t2.body.id;

    // TC-02: Driver 1 requests Driver 2's trip on Vehicle 2
    const forbiddenTrip = await request(app)
      .get(`/api/v1/trips/${trip2Id}`)
      .set('Authorization', `Bearer ${driverToken}`);
    expect([403, 404]).toContain(forbiddenTrip.status);

    // Add Trip Income
    const incRes = await request(app)
      .post(`/api/v1/trips/${trip1Id}/income`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ amount: 25000, income_type: 'Freight', payment_status: 'RECEIVED' });
    expect(incRes.status).toBe(201);
  });

  it('TC-04, TC-05, TC-06, TC-08, TC-09, TC-12: Expense lifecycle, profit math, notifications, audit log', async () => {
    // TC-04: Submit expense -> status PENDING, excluded from approved profit totals
    const expRes = await request(app)
      .post(`/api/v1/trips/${trip1Id}/expenses`)
      .set('Authorization', `Bearer ${driverToken}`)
      .field('category', 'diesel')
      .field('amount', '5000')
      .field('notes', 'Full tank')
      .field('idempotency_key', `idem-${trip1Id}-1`)
      .attach('receipt', Buffer.from('fake-jpg-bytes'), {
        filename: 'bill.jpg',
        contentType: 'image/jpeg',
      });
    expect(expRes.status).toBe(201);
    expect(expRes.body.status).toBe('PENDING');
    expect(expRes.body.receiptUrl).toMatch(/^\/api\/v1\/files\/receipts\//);
    pendingExpenseId = expRes.body.id;
    uploadedTestFiles.push(expRes.body.receiptUrl);

    // Idempotency retry returns same expense without duplicating
    const retryRes = await request(app)
      .post(`/api/v1/trips/${trip1Id}/expenses`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ category: 'diesel', amount: 5000, idempotency_key: `idem-${trip1Id}-1` });
    expect(retryRes.status).toBe(201);
    expect(retryRes.body.id).toBe(pendingExpenseId);

    // Protected receipt download works for Owner and owning Driver, blocked for Other Driver
    const fileRes = await request(app)
      .get(expRes.body.receiptUrl)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(fileRes.status).toBe(200);
    const otherFileRes = await request(app)
      .get(expRes.body.receiptUrl)
      .set('Authorization', `Bearer ${otherDriverToken}`);
    expect(otherFileRes.status).toBe(403);

    // Driver can edit while PENDING
    const editPending = await request(app)
      .patch(`/api/v1/expenses/${pendingExpenseId}`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ amount: 5500 });
    expect(editPending.status).toBe(200);
    expect(Number(editPending.body.amount)).toBe(5500);

    // TC-09: Owner receives notification of submitted expense
    const ownerNotifs = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerNotifs.status).toBe(200);
    expect(
      ownerNotifs.body.data.some((n: { type: string }) => n.type === 'EXPENSE_SUBMITTED'),
    ).toBe(true);

    // Before approval: Operating Profit does NOT deduct pending 5500
    const preProfit = await request(app)
      .get(`/api/v1/vehicles/${vehicle1Id}/profitability`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(preProfit.status).toBe(200);
    expect(preProfit.body.operating_profit).toBe(25000);
    expect(preProfit.body.pending_trip_expenses).toBe(5500);

    // TC-05: Owner approves expense
    const approveRes = await request(app)
      .post(`/api/v1/expenses/${pendingExpenseId}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ remarks: 'Verified bill' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.expense.status).toBe('APPROVED');
    approvedExpenseId = pendingExpenseId;

    // Duplicate approve returns 409 Conflict
    const dupApprove = await request(app)
      .post(`/api/v1/expenses/${approvedExpenseId}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    expect(dupApprove.status).toBe(409);

    // TC-08: Operating profit recalculates (25000 - 5500 = 19500)
    const postProfit = await request(app)
      .get(`/api/v1/vehicles/${vehicle1Id}/profitability`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(postProfit.status).toBe(200);
    expect(postProfit.body.operating_profit).toBe(19500);

    // TC-06: Driver cannot edit Approved expense directly
    const forbiddenEdit = await request(app)
      .patch(`/api/v1/expenses/${approvedExpenseId}`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ amount: 6000 });
    expect(forbiddenEdit.status).toBe(403);

    // Correction request flow + TC-12 Audit trail
    const reqCorrection = await request(app)
      .post(`/api/v1/expenses/${approvedExpenseId}/request-correction`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ remarks: 'Bill amount was 5600' });
    expect(reqCorrection.status).toBe(200);
    expect(reqCorrection.body.status).toBe('CORRECTION_REQUESTED');

    const ownerEdit = await request(app)
      .put(`/api/v1/expenses/${approvedExpenseId}/owner-edit`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amount: 5600, status: 'APPROVED', remarks: 'Updated after receipt check' });
    expect(ownerEdit.status).toBe(200);
    expect(Number(ownerEdit.body.amount)).toBe(5600);

    const auditLogs = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(auditLogs.status).toBe(200);
    const editLog = auditLogs.body.data.find(
      (l: { action: string; entityId: number }) =>
        l.action === 'OWNER_EDIT_EXPENSE' && l.entityId === approvedExpenseId,
    );
    expect(editLog).toBeTruthy();
    expect(editLog.oldValue.amount).toBe(5500);
    expect(editLog.newValue.amount).toBe(5600);
  });

  it('TC-07: Lower odometer reading is rejected/flagged and does not overwrite odometer', async () => {
    const lowOdo = await request(app)
      .post(`/api/v1/vehicles/${vehicle1Id}/odometer`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ odometer: 9000 });
    expect(lowOdo.status).toBe(400);

    const validOdo = await request(app)
      .post(`/api/v1/vehicles/${vehicle1Id}/odometer`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ odometer: 10500 });
    expect(validOdo.status).toBe(200);
    expect(validOdo.body.currentOdometer).toBe(10500);
  });

  it('TC-03: Reassigning driver keeps historical trips linked to original vehicle', async () => {
    const reassign = await request(app)
      .post(`/api/v1/vehicles/${vehicle2Id}/assign-driver`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ driver_id: driverId });
    expect(reassign.status).toBe(200);

    const v1History = await request(app)
      .get(`/api/v1/vehicles/${vehicle1Id}/history`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(v1History.status).toBe(200);
    expect(v1History.body.data.some((t: { id: number }) => t.id === trip1Id)).toBe(true);
  });

  it('Phase 2 & 3 endpoints: Fuel, Maintenance, Service, Insurance, Permits, Documents, Tyres, Loans, EMI, Customers, Vendors, Reports, Alerts', async () => {
    const customer = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acme Cement', phone: '9876543210' });
    expect(customer.status).toBe(201);

    const vendor = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Highway Diesel Hub', category: 'FUEL' });
    expect(vendor.status).toBe(201);

    const fuel = await request(app)
      .post('/api/v1/fuel-records')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        date: '2026-12-19',
        odometer: 10600,
        quantity: 50,
        cost: 4750,
        station: 'IOCL',
      });
    expect(fuel.status).toBe(201);

    const maint = await request(app)
      .post('/api/v1/maintenance-records')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        date: '2026-12-19',
        type: 'Brake Pad',
        cost: 3000,
        vendor_id: vendor.body.id,
      });
    expect(maint.status).toBe(201);

    const soonDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

    const svc = await request(app)
      .post('/api/v1/service-records')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        service_date: '2026-12-01',
        service_type: 'Oil Change',
        cost: 4000,
        odometer: 10500,
        next_service_date: soonDate,
      });
    expect(svc.status).toBe(201);

    const ins = await request(app)
      .post('/api/v1/insurance')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        provider: 'ICICI Lombard',
        policy_number: 'POL-TEST-01',
        start_date: '2026-01-01',
        expiry_date: soonDate,
        premium: 22000,
      });
    expect(ins.status).toBe(201);

    const permit = await request(app)
      .post('/api/v1/permits')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        document_type: 'National Permit',
        document_number: 'NP-100',
        issue_date: '2026-01-01',
        expiry_date: soonDate,
      });
    expect(permit.status).toBe(201);

    const doc = await request(app)
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle2Id,
        document_type: 'RC',
        document_url: 'https://example.com/rc.pdf',
      });
    expect(doc.status).toBe(201);

    const tyre = await request(app)
      .post('/api/v1/tyres')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        tyre_number: 'MRF-001',
        position: 'Front Left',
        brand: 'MRF',
        purchase_date: '2026-10-01',
        purchase_cost: 15000,
        installation_km: 10000,
        current_km: 10600,
      });
    expect(tyre.status).toBe(201);

    const loan = await request(app)
      .post('/api/v1/loans')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        vehicle_id: vehicle1Id,
        lender: 'HDFC Bank',
        principal_amount: 120000,
        interest_rate: 9.5,
        start_date: soonDate,
        end_date: '2027-05-01',
        emi_amount: 20000,
        tenure_months: 6,
      });
    expect(loan.status).toBe(201);
    loanId = loan.body.id;
    firstEmiId = loan.body.emiPayments[0].id;

    const emiSchedule = await request(app)
      .get(`/api/v1/loans/${loanId}/emi-schedule`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(emiSchedule.status).toBe(200);
    expect(emiSchedule.body.emiPayments).toHaveLength(6);

    const payEmi = await request(app)
      .patch(`/api/v1/emi-payments/${firstEmiId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ payment_status: 'PAID' });
    expect(payEmi.status).toBe(200);
    expect(payEmi.body.paymentStatus).toBe('PAID');

    // Run alert generator & verify alerts created
    const alertsRun = await request(app)
      .post('/api/v1/alerts/run')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(alertsRun.status).toBe(200);
    expect(alertsRun.body.alerts_generated).toBeGreaterThanOrEqual(3);

    // TC-10: Dashboard summary & profitability report
    const startMs = Date.now();
    const summary = await request(app)
      .get('/api/v1/reports/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    const elapsedMs = Date.now() - startMs;
    expect(summary.status).toBe(200);
    expect(summary.body.fleet.total).toBe(2);
    expect(summary.body.monthly_finance.income).toBe(25000);
    expect(elapsedMs).toBeLessThan(2000);

    const profitReport = await request(app)
      .get('/api/v1/reports/profitability')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(profitReport.status).toBe(200);
    expect(profitReport.body.totals.total_income).toBe(25000);
    // 5600 approved expense + 4750 fuel + 3000 maintenance = 13350; profit = 11650
    expect(profitReport.body.totals.total_expenses).toBe(13350);
    expect(profitReport.body.totals.operating_profit).toBe(11650);
  });

  it('TC-11: Rate limiting blocks repeated invalid OTP attempts', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app)
        .post('/api/v1/auth/verify-otp')
        .send({ mobile_number: TEST_RATE_LIMIT_MOBILE, otp: '000000' });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
