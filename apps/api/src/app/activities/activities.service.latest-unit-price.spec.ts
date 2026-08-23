import { DataSource, Order, Type as ActivityType } from '@prisma/client';

import { ActivitiesService } from './activities.service';

type ActivityRow = Pick<
  Order,
  'currency' | 'date' | 'type' | 'unitPrice' | 'quantity'
> & {
  SymbolProfile: { currency: string };
};

/**
 * Builds an ActivitiesService over an in-memory order table, so a test can
 * observe which activity the market price fallback picks and in which
 * currency it reports the result.
 */
function createActivitiesService({
  activities,
  exchangeRates = {}
}: {
  activities: ActivityRow[];
  exchangeRates?: { [currencyPair: string]: number };
}) {
  const prismaService = {
    order: {
      findFirst: ({
        where
      }: {
        where: { type?: { in: ActivityType[] } };
      }): Promise<ActivityRow> => {
        const types = where?.type?.in;

        const matching = activities
          .filter(({ type }) => {
            return !types || types.includes(type);
          })
          .sort((a, b) => {
            return b.date.getTime() - a.date.getTime();
          });

        return Promise.resolve(matching[0] ?? null);
      }
    }
  };

  const exchangeRateDataService = {
    toCurrencyAtDate: (
      aValue: number,
      aFromCurrency: string,
      aToCurrency: string
    ) => {
      if (aFromCurrency === aToCurrency) {
        return Promise.resolve(aValue);
      }

      const factor = exchangeRates[`${aFromCurrency}${aToCurrency}`];

      return Promise.resolve(
        factor === undefined ? undefined : aValue * factor
      );
    }
  };

  return new ActivitiesService(
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    exchangeRateDataService as any,
    null,
    prismaService as any,
    null,
    null
  );
}

const assetProfileIdentifier = {
  dataSource: DataSource.YAHOO,
  symbol: 'VTI'
};

describe('ActivitiesService', () => {
  describe('getLatestUnitPriceInAssetProfileCurrency', () => {
    it('ignores a dividend and uses the latest trade', async () => {
      const activitiesService = createActivitiesService({
        activities: [
          {
            SymbolProfile: { currency: 'USD' },
            currency: 'USD',
            date: new Date('2026-01-10'),
            quantity: 10,
            type: ActivityType.BUY,
            unitPrice: 250
          },
          {
            // A dividend of 1.42 per share is the most recent activity. Using
            // its unit price as the market price would value the holding at
            // roughly half a percent of its worth.
            SymbolProfile: { currency: 'USD' },
            currency: 'USD',
            date: new Date('2026-03-20'),
            quantity: 10,
            type: ActivityType.DIVIDEND,
            unitPrice: 1.42
          }
        ]
      });

      const marketPrice =
        await activitiesService.getLatestUnitPriceInAssetProfileCurrency(
          assetProfileIdentifier
        );

      expect(marketPrice).toEqual(250);
    });

    it('converts the unit price into the currency of the asset profile', async () => {
      const activitiesService = createActivitiesService({
        // The account is in CZK while the ETF is quoted in EUR, so the stored
        // unit price of 3585.09 is CZK and must not be read as EUR
        activities: [
          {
            SymbolProfile: { currency: 'EUR' },
            currency: 'CZK',
            date: new Date('2026-02-02'),
            quantity: 1,
            type: ActivityType.BUY,
            unitPrice: 3585.09
          }
        ],
        exchangeRates: { CZKEUR: 1 / 24.5 }
      });

      const marketPrice =
        await activitiesService.getLatestUnitPriceInAssetProfileCurrency(
          assetProfileIdentifier
        );

      expect(marketPrice).toBeCloseTo(146.33, 2);
    });

    it('uses the latest sell when it is more recent than the latest buy', async () => {
      const activitiesService = createActivitiesService({
        activities: [
          {
            SymbolProfile: { currency: 'USD' },
            currency: 'USD',
            date: new Date('2026-01-10'),
            quantity: 10,
            type: ActivityType.BUY,
            unitPrice: 250
          },
          {
            SymbolProfile: { currency: 'USD' },
            currency: 'USD',
            date: new Date('2026-02-10'),
            quantity: 4,
            type: ActivityType.SELL,
            unitPrice: 300
          }
        ]
      });

      const marketPrice =
        await activitiesService.getLatestUnitPriceInAssetProfileCurrency(
          assetProfileIdentifier
        );

      expect(marketPrice).toEqual(300);
    });

    it('returns 0 when there is no trade to fall back to', async () => {
      const activitiesService = createActivitiesService({
        activities: [
          {
            SymbolProfile: { currency: 'USD' },
            currency: 'USD',
            date: new Date('2026-03-20'),
            quantity: 10,
            type: ActivityType.DIVIDEND,
            unitPrice: 1.42
          }
        ]
      });

      const marketPrice =
        await activitiesService.getLatestUnitPriceInAssetProfileCurrency(
          assetProfileIdentifier
        );

      expect(marketPrice).toEqual(0);
    });

    it('returns 0 rather than an unconverted price when no exchange rate exists', async () => {
      const activitiesService = createActivitiesService({
        activities: [
          {
            SymbolProfile: { currency: 'EUR' },
            currency: 'CZK',
            date: new Date('2026-02-02'),
            quantity: 1,
            type: ActivityType.BUY,
            unitPrice: 3585.09
          }
        ]
      });

      const marketPrice =
        await activitiesService.getLatestUnitPriceInAssetProfileCurrency(
          assetProfileIdentifier
        );

      expect(marketPrice).toEqual(0);
    });
  });
});
