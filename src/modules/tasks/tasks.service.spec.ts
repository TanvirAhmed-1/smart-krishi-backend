import { TasksService } from './tasks.service';

describe('TasksService — Lifecycle Scheduling & Short-Duration Crops', () => {
  const service = new TasksService({ isConnected: () => false } as any);

  it('schedules all intermediate tasks before harvest for short-duration leafy crops (red-amaranth)', () => {
    const res = service.generateSchedule({
      cropSlug: 'red-amaranth',
      plantingDate: '2026-12-27',
      area: 1,
      unit: 'bigha',
    });

    const harvestTask = res.data.tasks.find((t: any) => t.taskType === 'HARVEST');
    expect(harvestTask).toBeDefined();
    for (const task of res.data.tasks) {
      expect(task.dayOffset).toBeLessThanOrEqual(harvestTask!.dayOffset);
    }
  });

  it('falls back safely when plantingDate is invalid instead of throwing RangeError', () => {
    const res = service.generateSchedule({
      cropSlug: 'potato',
      plantingDate: 'not-a-valid-date',
      area: 1,
      unit: 'bigha',
    });

    expect(res.data.plantingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.data.tasks.length).toBe(8);
  });
});
