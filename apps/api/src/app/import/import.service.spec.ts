import { DataSource, Prisma, SymbolProfile } from '@prisma/client';

import { ImportService } from './import.service';

/**
 * Builds an ImportService whose collaborators are stubbed down to the few
 * calls the asset profile branch of import() makes, so a test can observe
 * exactly which asset profiles get created.
 */
function createImportService({
  existingAssetProfiles
}: {
  existingAssetProfiles: Partial<SymbolProfile>[];
}) {
  const addedAssetProfiles: Prisma.SymbolProfileCreateInput[] = [];

  const symbolProfileService = {
    add: (assetProfile: Prisma.SymbolProfileCreateInput) => {
      addedAssetProfiles.push(assetProfile);

      return Promise.resolve(assetProfile);
    },
    getCustomSymbolProfilesByNames: () => {
      return Promise.resolve([]);
    },
    getSymbolProfiles: () => {
      return Promise.resolve(existingAssetProfiles);
    }
  };

  const dataProviderService = {
    validateActivities: () => {
      return Promise.resolve([]);
    }
  };

  const activitiesService = {
    createActivity: ({ data }: { data: { symbolProfileId?: string } }) => {
      return Promise.resolve({ ...data, SymbolProfile: {} });
    },
    getActivities: () => {
      return Promise.resolve({ activities: [], count: 0 });
    }
  };

  const importService = new ImportService(
    { getAccounts: () => Promise.resolve([]) } as any,
    activitiesService as any,
    { buildFiltersFromQueryParams: () => [] } as any,
    {
      addJobToQueue: () => Promise.resolve(),
      gatherSymbols: () => Promise.resolve()
    } as any,
    dataProviderService as any,
    { toCurrencyAtDate: (aValue: number) => Promise.resolve(aValue) } as any,
    { updateMany: () => Promise.resolve([]) } as any,
    {} as any,
    {} as any,
    symbolProfileService as any,
    { getTagsForUser: () => Promise.resolve([]) } as any
  );

  return { addedAssetProfiles, importService };
}

const user = {
  id: 'ff1f5d0e-9d0f-4d1f-8f6d-3b1a2c4d5e6f',
  subscription: { type: 'Basic' },
  settings: { settings: { baseCurrency: 'USD' } }
} as any;

function importAssetProfile({
  existingAssetProfiles
}: {
  existingAssetProfiles: Partial<SymbolProfile>[];
}) {
  const { addedAssetProfiles, importService } = createImportService({
    existingAssetProfiles
  });

  const assetProfilesWithMarketDataDto = [
    {
      currency: 'USD',
      dataSource: DataSource.YAHOO,
      marketData: [],
      name: 'Vanguard Total Stock Market Index Fund ETF Shares',
      symbol: 'VTI'
    }
  ] as any;

  return importService
    .import({
      assetProfilesWithMarketDataDto,
      user,
      accountsWithBalancesDto: [],
      activitiesDto: [
        {
          currency: 'USD',
          dataSource: DataSource.YAHOO,
          date: '2026-01-05T00:00:00.000Z',
          fee: 0,
          quantity: 1,
          symbol: 'VTI',
          type: 'BUY',
          unitPrice: 100
        }
      ] as any,
      maxActivitiesToImport: 100,
      platformsDto: [],
      tagsDto: []
    })
    .then(() => {
      return {
        addedAssetProfiles,
        // The symbol the activity ended up pointing at
        importedSymbol: assetProfilesWithMarketDataDto[0].symbol
      };
    });
}

/**
 * Builds an ImportService whose activities service already holds the given
 * activities, so a test can observe whether an import of the same activity is
 * flagged as a duplicate.
 */
function createImportServiceWithExistingActivities(
  existingActivities: unknown[]
) {
  const importService = new ImportService(
    { getAccounts: () => Promise.resolve([]) } as any,
    {
      createActivity: ({ data }: { data: unknown }) =>
        Promise.resolve({ ...(data as object), SymbolProfile: {} }),
      getActivities: () =>
        Promise.resolve({
          activities: existingActivities,
          count: existingActivities.length
        })
    } as any,
    { buildFiltersFromQueryParams: () => [] } as any,
    {
      addJobToQueue: () => Promise.resolve(),
      gatherSymbols: () => Promise.resolve()
    } as any,
    { validateActivities: () => Promise.resolve([]) } as any,
    { toCurrencyAtDate: (aValue: number) => Promise.resolve(aValue) } as any,
    { updateMany: () => Promise.resolve([]) } as any,
    {} as any,
    {} as any,
    {
      add: (assetProfile: unknown) => Promise.resolve(assetProfile),
      getCustomSymbolProfilesByNames: () => Promise.resolve([]),
      getSymbolProfiles: () => Promise.resolve([])
    } as any,
    { getTagsForUser: () => Promise.resolve([]) } as any
  );

  return importService;
}

const activityToImport = {
  currency: 'USD',
  dataSource: DataSource.YAHOO,
  date: '2026-01-05T00:00:00.000Z',
  fee: 1.5,
  quantity: 2,
  symbol: 'VTI',
  type: 'BUY',
  unitPrice: 100
};

const existingActivity = {
  assetProfile: {
    currency: 'USD',
    dataSource: DataSource.YAHOO,
    symbol: 'VTI'
  },
  currency: 'USD',
  date: new Date('2026-01-05T00:00:00.000Z'),
  fee: 1.5,
  quantity: 2,
  type: 'BUY',
  unitPrice: 100
};

describe('ImportService', () => {
  describe('import with an existing asset profile', () => {
    it('reuses a global asset profile instead of cloning it under a generated symbol', async () => {
      const { addedAssetProfiles, importedSymbol } = await importAssetProfile({
        // Asset profiles gathered from a data provider, and those created in
        // the Admin Control panel, are stored with userId null
        existingAssetProfiles: [
          { dataSource: DataSource.YAHOO, symbol: 'VTI', userId: null }
        ]
      });

      expect(addedAssetProfiles).toHaveLength(0);
      expect(importedSymbol).toEqual('VTI');
    });

    it('reuses an asset profile already owned by the importing user', async () => {
      const { addedAssetProfiles, importedSymbol } = await importAssetProfile({
        existingAssetProfiles: [
          { dataSource: DataSource.YAHOO, symbol: 'VTI', userId: user.id }
        ]
      });

      expect(addedAssetProfiles).toHaveLength(0);
      expect(importedSymbol).toEqual('VTI');
    });

    it('clones an asset profile that belongs to a different user', async () => {
      const { addedAssetProfiles, importedSymbol } = await importAssetProfile({
        existingAssetProfiles: [
          {
            dataSource: DataSource.YAHOO,
            symbol: 'VTI',
            userId: '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d'
          }
        ]
      });

      expect(addedAssetProfiles).toHaveLength(1);
      expect(importedSymbol).not.toEqual('VTI');
    });

    it('creates the asset profile when none exists yet', async () => {
      const { addedAssetProfiles, importedSymbol } = await importAssetProfile({
        existingAssetProfiles: []
      });

      expect(addedAssetProfiles).toHaveLength(1);
      expect(importedSymbol).toEqual('VTI');
    });
  });

  describe('duplicate detection on a dry run', () => {
    it('flags an activity that is already stored', async () => {
      const importService = createImportServiceWithExistingActivities([
        existingActivity
      ]);

      const [activity] = await importService.import({
        user,
        accountsWithBalancesDto: [],
        activitiesDto: [activityToImport] as any,
        assetProfilesWithMarketDataDto: [],
        isDryRun: true,
        maxActivitiesToImport: 100,
        platformsDto: [],
        tagsDto: []
      });

      expect(activity.error).toEqual({ code: 'IS_DUPLICATE' });
    });

    it('flags a duplicate when the stored activity has a null comment and the import omits it', async () => {
      const importService = createImportServiceWithExistingActivities([
        { ...existingActivity, comment: null }
      ]);

      const [activity] = await importService.import({
        user,
        accountsWithBalancesDto: [],
        activitiesDto: [activityToImport] as any,
        assetProfilesWithMarketDataDto: [],
        isDryRun: true,
        maxActivitiesToImport: 100,
        platformsDto: [],
        tagsDto: []
      });

      expect(activity.error).toEqual({ code: 'IS_DUPLICATE' });
    });

    it('does not flag an activity that differs in quantity', async () => {
      const importService = createImportServiceWithExistingActivities([
        existingActivity
      ]);

      const [activity] = await importService.import({
        user,
        accountsWithBalancesDto: [],
        activitiesDto: [{ ...activityToImport, quantity: 3 }] as any,
        assetProfilesWithMarketDataDto: [],
        isDryRun: true,
        maxActivitiesToImport: 100,
        platformsDto: [],
        tagsDto: []
      });

      expect(activity.error).toBeUndefined();
    });
  });
});
