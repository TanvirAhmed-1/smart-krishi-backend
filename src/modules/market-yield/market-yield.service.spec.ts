import { MarketYieldService } from './market-yield.service';

describe('MarketYieldService — 3-Year Price Forecast, Profitability & Moderation', () => {
  const mockDb = {
    isConnected: () => false,
  } as any;

  let service: MarketYieldService;

  beforeEach(() => {
    service = new MarketYieldService(mockDb);
  });

  it('computes a valid weighted probability band and marks REFERENCE_BASELINE as LOW confidence', () => {
    const forecast = service.computeProbabilityForecast([
      { year: 2023, minPriceBdtPerKg: 26, avgPriceBdtPerKg: 30, maxPriceBdtPerKg: 34, verifiedStatus: 'REFERENCE_BASELINE' },
      { year: 2024, minPriceBdtPerKg: 28, avgPriceBdtPerKg: 32, maxPriceBdtPerKg: 36, verifiedStatus: 'REFERENCE_BASELINE' },
      { year: 2025, minPriceBdtPerKg: 30, avgPriceBdtPerKg: 34, maxPriceBdtPerKg: 38, verifiedStatus: 'REFERENCE_BASELINE' },
    ]);

    expect(forecast.isGuaranteed).toBe(false);
    expect(forecast.confidence).toBe('LOW');
    expect(forecast.lowPriceBdtPerKg).toBeLessThan(forecast.expectedPriceBdtPerKg);
    expect(forecast.highPriceBdtPerKg).toBeGreaterThan(forecast.expectedPriceBdtPerKg);
    expect(forecast.expectedPricePerMaundBdt).toBe(Math.round(forecast.expectedPriceBdtPerKg * 40));
    expect(forecast.trendPercent).toBeGreaterThan(0);
  });

  it('upgrades confidence to HIGH when 3+ years of VERIFIED_OFFICIAL data exist', () => {
    const forecast = service.computeProbabilityForecast([
      { year: 2023, minPriceBdtPerKg: 28, avgPriceBdtPerKg: 31, maxPriceBdtPerKg: 35, verifiedStatus: 'VERIFIED_OFFICIAL' },
      { year: 2024, minPriceBdtPerKg: 29, avgPriceBdtPerKg: 33, maxPriceBdtPerKg: 37, verifiedStatus: 'VERIFIED_OFFICIAL' },
      { year: 2025, minPriceBdtPerKg: 30, avgPriceBdtPerKg: 35, maxPriceBdtPerKg: 39, verifiedStatus: 'VERIFIED_OFFICIAL' },
    ]);

    expect(forecast.confidence).toBe('HIGH');
  });

  it('serves real official FAOSTAT 3-year producer prices for mapped crops and supports Admin upsert + moderation', async () => {
    const official = await service.getCropPriceInsights('boro-rice');
    expect(official.data.usingBaselineReference).toBe(false);
    expect(official.data.priceHistory).toHaveLength(3);
    expect(official.data.priceHistory[0].verifiedStatus).toBe('VERIFIED_OFFICIAL');
    expect(official.data.forecast.confidence).toBe('HIGH');
    expect(official.data.quickSummaryPerBigha.breakEvenPriceBdtPerKg).toBeGreaterThan(0);

    // Admin adds custom district verified prices
    await service.adminUpsertPrice({
      cropSlug: 'boro-rice',
      year: 2023,
      season: 'Rabi',
      region: 'Bogura',
      minPriceBdtPerKg: 28,
      avgPriceBdtPerKg: 32,
      maxPriceBdtPerKg: 36,
      sourceName: 'DAM Official Report',
      verifiedStatus: 'VERIFIED_OFFICIAL',
    });

    const afterAdmin = await service.getCropPriceInsights('boro-rice');
    expect(afterAdmin.data.usingBaselineReference).toBe(false);
    expect(afterAdmin.data.forecast.confidence).toBe('MEDIUM');

    // Reject invalid price order (min > avg)
    await expect(
      service.adminUpsertPrice({
        cropSlug: 'boro-rice',
        year: 2024,
        minPriceBdtPerKg: 40,
        avgPriceBdtPerKg: 30,
        maxPriceBdtPerKg: 50,
        sourceName: 'DAM Official Report',
      }),
    ).rejects.toThrow();

    // Farmer submits report -> PENDING -> Admin approves
    const rep = await service.submitFarmerReport('boro-rice', {
      districtBn: 'বগুড়া',
      priceBdtPerKg: 35,
    });
    expect(rep.data.status).toBe('PENDING');

    const moderated = await service.adminModerateReport(rep.data._id, 'APPROVED');
    expect(moderated.data.status).toBe('APPROVED');
  });
});
