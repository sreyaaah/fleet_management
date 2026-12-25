import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/utils/crypto';

const prisma = new PrismaClient();

async function main() {
  const ownerPassword = await hashPassword('Owner@123');
  const driverPassword = await hashPassword('Driver@123');

  const ownerUser = await prisma.user.upsert({
    where: { mobileNumber: '9999999999' },
    update: {},
    create: {
      mobileNumber: '9999999999',
      passwordHash: ownerPassword,
      role: 'OWNER',
      status: 'ACTIVE',
      owner: {
        create: {
          businessName: 'Sri Balaji Logistics',
          address: 'Chennai, Tamil Nadu',
        },
      },
    },
    include: { owner: true },
  });

  const ownerId = ownerUser.owner!.id;

  const driver1User = await prisma.user.upsert({
    where: { mobileNumber: '8888888888' },
    update: {},
    create: {
      mobileNumber: '8888888888',
      passwordHash: driverPassword,
      role: 'DRIVER',
      status: 'ACTIVE',
      driver: {
        create: {
          ownerId,
          name: 'Rajesh Kumar',
          licenseNumber: 'TN0120200012345',
          activeStatus: true,
        },
      },
    },
    include: { driver: true },
  });

  const driver2User = await prisma.user.upsert({
    where: { mobileNumber: '7777777777' },
    update: {},
    create: {
      mobileNumber: '7777777777',
      passwordHash: driverPassword,
      role: 'DRIVER',
      status: 'ACTIVE',
      driver: {
        create: {
          ownerId,
          name: 'Suresh Babu',
          licenseNumber: 'TN0120190054321',
          activeStatus: true,
        },
      },
    },
    include: { driver: true },
  });

  const vehicle1 = await prisma.vehicle.upsert({
    where: { registrationNumber: 'TN01AB1234' },
    update: {},
    create: {
      ownerId,
      registrationNumber: 'TN01AB1234',
      type: 'Truck',
      manufacturer: 'Tata',
      model: 'LPT 1618',
      purchaseDate: new Date('2023-04-15'),
      purchasePrice: 2450000,
      currentOdometer: 45200,
      status: 'ACTIVE',
    },
  });

  const vehicle2 = await prisma.vehicle.upsert({
    where: { registrationNumber: 'TN01CD5678' },
    update: {},
    create: {
      ownerId,
      registrationNumber: 'TN01CD5678',
      type: 'Tempo',
      manufacturer: 'Ashok Leyland',
      model: 'Dost+',
      purchaseDate: new Date('2024-01-10'),
      purchasePrice: 950000,
      currentOdometer: 18400,
      status: 'ACTIVE',
    },
  });

  const existingAssign1 = await prisma.vehicleDriverAssignment.findFirst({
    where: { vehicleId: vehicle1.id, assignedTo: null },
  });
  if (!existingAssign1) {
    await prisma.vehicleDriverAssignment.create({
      data: {
        vehicleId: vehicle1.id,
        driverId: driver1User.driver!.id,
      },
    });
  }

  const existingAssign2 = await prisma.vehicleDriverAssignment.findFirst({
    where: { vehicleId: vehicle2.id, assignedTo: null },
  });
  if (!existingAssign2) {
    await prisma.vehicleDriverAssignment.create({
      data: {
        vehicleId: vehicle2.id,
        driverId: driver2User.driver!.id,
      },
    });
  }

  console.log('Seed completed:', {
    ownerMobile: '9999999999 (password: Owner@123)',
    driver1Mobile: '8888888888 (password: Driver@123, vehicle: TN01AB1234)',
    driver2Mobile: '7777777777 (password: Driver@123, vehicle: TN01CD5678)',
  });
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
