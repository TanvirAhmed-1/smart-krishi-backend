import { WeatherService } from './weather.service';

describe('WeatherService — Farmer Today Guide', () => {
  const service = new WeatherService({ isConnected: () => false } as any);

  it('tells farmers to WAIT on spraying and harvesting during heavy rain probability', () => {
    const guide = service.computeFarmerTodayGuide(
      {
        time: '2026-12-24T10:00',
        temperatureC: 25,
        apparentTemperatureC: 27,
        humidityPercent: 88,
        precipitationMm: 2,
        rainMm: 2,
        cloudCoverPercent: 90,
        windSpeedKmh: 14,
        windDirectionDeg: 180,
        weatherCode: 63,
        soilMoisture0to7cm: 0.32,
        soilMoisture7to28cm: 0.35,
        soilTemp0to7cm: 24,
        et0HourlyMm: 0.1,
        vapourPressureDeficitKpa: 0.4,
        measurementType: 'CURRENT_MODEL',
      },
      [
        {
          date: '2026-12-24',
          tempMaxC: 27,
          tempMinC: 21,
          precipitationMm: 22,
          rainProbabilityPercent: 85,
          windMaxKmh: 20,
          et0DailyMm: 2,
          weatherCode: 63,
          measurementType: 'FORECAST',
        },
      ],
    );

    expect(guide.canSpray.status).toBe('WAIT');
    expect(guide.canHarvest.status).toBe('WAIT');
    expect(guide.canIrrigate.status).toBe('WAIT');
    expect(guide.conditionBn).toBe('বৃষ্টিপাত');
  });

  it('marks clear, calm, dry weather as GOOD for spraying and harvesting', () => {
    const guide = service.computeFarmerTodayGuide(
      {
        time: '2026-12-24T10:00',
        temperatureC: 24,
        apparentTemperatureC: 24,
        humidityPercent: 55,
        precipitationMm: 0,
        rainMm: 0,
        cloudCoverPercent: 10,
        windSpeedKmh: 6,
        windDirectionDeg: 90,
        weatherCode: 0,
        soilMoisture0to7cm: 0.28,
        soilMoisture7to28cm: 0.3,
        soilTemp0to7cm: 22,
        et0HourlyMm: 0.3,
        vapourPressureDeficitKpa: 1.1,
        measurementType: 'CURRENT_MODEL',
      },
      [
        {
          date: '2026-12-24',
          tempMaxC: 26,
          tempMinC: 15,
          precipitationMm: 0,
          rainProbabilityPercent: 5,
          windMaxKmh: 10,
          et0DailyMm: 3,
          weatherCode: 0,
          measurementType: 'FORECAST',
        },
      ],
    );

    expect(guide.canSpray.status).toBe('GOOD');
    expect(guide.canHarvest.status).toBe('GOOD');
    expect(guide.canIrrigate.status).toBe('GOOD');
  });
});
