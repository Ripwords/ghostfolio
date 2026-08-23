import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import 'reflect-metadata';

import { UpdateAssetProfileDto } from './update-asset-profile.dto';

/**
 * Country and sector weights are ratios in the range 0 to 1, which is what the
 * data enhancers produce: a single-country stock is stored as weight 1.
 *
 * #6920 reports geographical allocations inflated roughly a hundredfold, which
 * is what a profile carrying percentage-scale weights such as 61.6 produces.
 * The endpoints reject those since #7316 and #7319. These tests pin the scale
 * down so it cannot drift back.
 */
describe('UpdateAssetProfileDto', () => {
  describe('country weights', () => {
    it('rejects a weight expressed as a percentage', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        countries: [{ code: 'US', weight: 61.6 }]
      });

      const [error] = validateSync(dto);

      expect(error?.children?.[0]?.children?.[0]?.constraints).toHaveProperty(
        'max'
      );
    });

    it('accepts a weight expressed as a ratio', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        countries: [{ code: 'US', weight: 0.616 }]
      });

      expect(validateSync(dto)).toHaveLength(0);
    });

    it('accepts a weight of 1 for a single country', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        countries: [{ code: 'CH', weight: 1 }]
      });

      expect(validateSync(dto)).toHaveLength(0);
    });

    it('rejects a negative weight', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        countries: [{ code: 'US', weight: -0.1 }]
      });

      expect(validateSync(dto).length).toBeGreaterThan(0);
    });
  });

  describe('sector weights', () => {
    it('rejects a weight expressed as a percentage', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        sectors: [{ name: 'Technology', weight: 42 }]
      });

      expect(validateSync(dto).length).toBeGreaterThan(0);
    });

    it('accepts a weight expressed as a ratio', () => {
      const dto = plainToInstance(UpdateAssetProfileDto, {
        sectors: [{ name: 'Technology', weight: 0.42 }]
      });

      expect(validateSync(dto)).toHaveLength(0);
    });
  });
});
