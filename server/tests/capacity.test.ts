import mongoose from 'mongoose';
import './setup';
import { CapacityService } from '../src/services/capacity.service';
import { Student, SubscriptionPlan } from '../src/models';
import { INITIAL_PLANS, SUBSCRIPTION_TIERS } from '../src/constants';

describe('CapacityService & Unlimited Student Workspace Engine', () => {
  let staffId: mongoose.Types.ObjectId;

  beforeEach(async () => {
    await SubscriptionPlan.insertMany(INITIAL_PLANS);
    staffId = new mongoose.Types.ObjectId();
  });

  test('auto-assigns Free plan with unlimited student seats (999999) on first lookup', async () => {
    const sub = await CapacityService.getActiveSubscription('staff', staffId);
    expect(sub).toBeDefined();
    expect(sub.tier).toBe(SUBSCRIPTION_TIERS.FREE);
    expect(sub.studentCapacity).toBe(999999);
  });

  test('tracks distinct active students accurately without artificial seat blocks', async () => {
    for (let i = 1; i <= 12; i++) {
      await Student.create({
        studentIdNumber: `STU-00${i}`,
        firstName: `First${i}`,
        lastName: `Last${i}`,
        email: `student${i}@test.com`,
        createdByStaffId: staffId,
        status: 'active',
      });
    }

    const check = await CapacityService.verifyCapacity('staff', staffId, 1);
    expect(check.currentUsage).toBe(12);
    expect(check.maxCapacity).toBe(999999);
    expect(check.allowed).toBe(true);

    await expect(CapacityService.assertCanAddStudents('staff', staffId, 5)).resolves.toBeUndefined();
  });

  test('does not double count duplicate students within the same staff workspace', async () => {
    await Student.create({
      studentIdNumber: 'STU-100',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane.doe@example.com',
      createdByStaffId: staffId,
      status: 'active',
    });

    const usage = await CapacityService.getUsageCount('staff', staffId);
    expect(usage).toBe(1);

    const check = await CapacityService.verifyCapacity('staff', staffId, 1);
    expect(check.remainingCapacity).toBe(999999);
  });

  test('archiving a student immediately decrements distinct active usage count', async () => {
    const student = await Student.create({
      studentIdNumber: 'STU-RELEASE',
      firstName: 'Alice',
      lastName: 'Smith',
      email: 'alice@example.com',
      createdByStaffId: staffId,
      status: 'active',
    });

    expect(await CapacityService.getUsageCount('staff', staffId)).toBe(1);

    student.status = 'archived';
    await student.save();

    expect(await CapacityService.getUsageCount('staff', staffId)).toBe(0);
  });
});
