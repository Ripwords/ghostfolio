import { DataSource, MarketData } from '@prisma/client';
import { parseISO, subDays } from 'date-fns';

import { ExchangeRateDataService } from './exchange-rate-data.service';

/**
 * Builds an ExchangeRateDataService backed by an in-memory MarketData table.
 *
 * `marketDataBySymbolAndDate` is keyed by `${symbol}:${yyyy-MM-dd}` so a test
 * can express exactly which rates exist on which days, which is the crux of
 * the weekend / public holiday scenarios below.
 */
function createExchangeRateDataService(marketDataBySymbolAndDate: {
  [symbolAndDate: string]: number;
}) {
  const marketDataService = {
    get: ({
      date,
      symbol
    }: {
      dataSource: DataSource;
      date: Date;
      symbol: string;
    }): Promise<MarketData> => {
      const key = `${symbol}:${date.toISOString().slice(0, 10)}`;
      const marketPrice = marketDataBySymbolAndDate[key];

      return Promise.resolve(
        marketPrice === undefined
          ? null
          : ({ marketPrice, symbol } as MarketData)
      );
    },
    getPrecedingOrEqual: ({
      date,
      maxLookbackDays = 7,
      symbol
    }: {
      dataSource: DataSource;
      date: Date;
      maxLookbackDays?: number;
      symbol: string;
    }): Promise<MarketData> => {
      const earliestDate = subDays(date, maxLookbackDays);

      const candidates = Object.entries(marketDataBySymbolAndDate)
        .map(([key, marketPrice]) => {
          const [candidateSymbol, dateString] = key.split(':');

          return {
            marketPrice,
            date: parseISO(dateString),
            symbol: candidateSymbol
          } as MarketData;
        })
        .filter((marketData) => {
          return (
            marketData.symbol === symbol &&
            marketData.date <= date &&
            marketData.date >= earliestDate
          );
        })
        .sort((a, b) => {
          return b.date.getTime() - a.date.getTime();
        });

      return Promise.resolve(candidates[0] ?? null);
    },
    getRange: ({
      assetProfileIdentifiers,
      dateQuery
    }: {
      assetProfileIdentifiers: { dataSource: DataSource; symbol: string }[];
      dateQuery: { gte: Date; lt: Date };
    }): Promise<MarketData[]> => {
      const symbols = assetProfileIdentifiers.map(({ symbol }) => {
        return symbol;
      });

      const marketData = Object.entries(marketDataBySymbolAndDate)
        .map(([key, marketPrice]) => {
          const [symbol, dateString] = key.split(':');

          return {
            marketPrice,
            symbol,
            date: parseISO(dateString)
          } as MarketData;
        })
        .filter(({ date, symbol }) => {
          return (
            symbols.includes(symbol) &&
            date >= dateQuery.gte &&
            date < dateQuery.lt
          );
        });

      return Promise.resolve(marketData);
    }
  };

  const dataProviderService = {
    getDataSourceForExchangeRates: () => {
      return 'YAHOO' as DataSource;
    }
  };

  const exchangeRateDataService = new ExchangeRateDataService(
    dataProviderService as any,
    marketDataService as any,
    null,
    null
  );

  // Mirror what initialize() derives from DERIVED_CURRENCIES without touching
  // the database.
  exchangeRateDataService['derivedCurrencyFactors'] = {
    GBPGBp: 100,
    GBpGBP: 1 / 100,
    ILAILS: 1 / 100,
    ILSILA: 100,
    ZARZAc: 100,
    ZAcZAR: 1 / 100
  };

  return exchangeRateDataService;
}

describe('ExchangeRateDataService', () => {
  describe('toCurrencyAtDate with derived currencies', () => {
    // 2026-05-01 is a Friday
    const friday = parseISO('2026-05-01');

    it('converts a derived currency (GBp) to another currency via its root currency', async () => {
      const exchangeRateDataService = createExchangeRateDataService({
        'USDEUR:2026-05-01': 0.92,
        'USDGBP:2026-05-01': 0.79
      });

      // 100 GBp is 1 GBP. 1 GBP is (1 / 0.79) USD, which is
      // (1 / 0.79) * 0.92 EUR = 1.16455... EUR
      const result = await exchangeRateDataService.toCurrencyAtDate(
        100,
        'GBp',
        'EUR',
        friday
      );

      expect(result).toBeCloseTo(1.164556, 5);
    });

    it('converts into a derived currency (GBp) via its root currency', async () => {
      const exchangeRateDataService = createExchangeRateDataService({
        'USDEUR:2026-05-01': 0.92,
        'USDGBP:2026-05-01': 0.79
      });

      // 1 EUR is (1 / 0.92) USD = 1.08695... USD, which is
      // 1.08695... * 0.79 GBP = 0.858695... GBP = 85.8695... GBp
      const result = await exchangeRateDataService.toCurrencyAtDate(
        1,
        'EUR',
        'GBp',
        friday
      );

      expect(result).toBeCloseTo(85.869565, 5);
    });

    it('converts a derived currency to its own root currency', async () => {
      const exchangeRateDataService = createExchangeRateDataService({});

      const result = await exchangeRateDataService.toCurrencyAtDate(
        250,
        'GBp',
        'GBP',
        friday
      );

      expect(result).toBeCloseTo(2.5, 10);
    });

    it('converts a derived currency to itself without consulting market data', async () => {
      const exchangeRateDataService = createExchangeRateDataService({});

      const result = await exchangeRateDataService.toCurrencyAtDate(
        42,
        'GBp',
        'GBp',
        friday
      );

      expect(result).toEqual(42);
    });
  });

  describe('toCurrencyAtDate when the exact date has no market data', () => {
    // 2026-05-02 is a Saturday, so no exchange rate is published for it
    const saturday = parseISO('2026-05-02');

    it('falls back to the most recent preceding rate', async () => {
      const exchangeRateDataService = createExchangeRateDataService({
        'USDEUR:2026-05-01': 0.92
      });

      const result = await exchangeRateDataService.toCurrencyAtDate(
        100,
        'USD',
        'EUR',
        saturday
      );

      expect(result).toBeCloseTo(92, 10);
    });

    it('falls back to the most recent preceding rate for an indirect conversion', async () => {
      const exchangeRateDataService = createExchangeRateDataService({
        'USDEUR:2026-05-01': 0.92,
        'USDGBP:2026-05-01': 0.79
      });

      const result = await exchangeRateDataService.toCurrencyAtDate(
        100,
        'GBP',
        'EUR',
        saturday
      );

      expect(result).toBeCloseTo(116.455696, 5);
    });

    it('returns undefined when no rate exists on or before the requested date', async () => {
      const exchangeRateDataService = createExchangeRateDataService({});

      const result = await exchangeRateDataService.toCurrencyAtDate(
        100,
        'USD',
        'EUR',
        saturday
      );

      expect(result).toBeUndefined();
    });
  });

  describe('getExchangeRatesByCurrency with derived currencies', () => {
    it('resolves a derived currency over a date range via its root currency', async () => {
      const exchangeRateDataService = createExchangeRateDataService({
        'USDEUR:2026-05-01': 0.92,
        'USDGBP:2026-05-01': 0.79
      });

      const exchangeRates =
        await exchangeRateDataService.getExchangeRatesByCurrency({
          currencies: ['GBp'],
          endDate: parseISO('2026-05-01'),
          startDate: parseISO('2026-05-01'),
          targetCurrency: 'EUR'
        });

      // 1 GBp is 0.01 GBP, which is (1 / 0.79) * 0.92 * 0.01 EUR
      expect(exchangeRates['GBpEUR']['2026-05-01']).toBeCloseTo(0.011646, 5);
    });

    it('resolves a derived currency against its own root currency', async () => {
      const exchangeRateDataService = createExchangeRateDataService({});

      const exchangeRates =
        await exchangeRateDataService.getExchangeRatesByCurrency({
          currencies: ['GBp'],
          endDate: parseISO('2026-05-01'),
          startDate: parseISO('2026-05-01'),
          targetCurrency: 'GBP'
        });

      expect(exchangeRates['GBpGBP']['2026-05-01']).toBeCloseTo(0.01, 10);
    });
  });
});
