import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ApiError, fetchChannels, fetchFilters } from '../services/api';
import type { CategorySummary, Channel, CountrySummary } from '../types/tv';

interface CachedCatalogMemory {
  version: number;
  channels: Channel[];
  countries: CountrySummary[];
  categories: CategorySummary[];
  languages: string[];
}

let memoryCatalog: CachedCatalogMemory | null = null;
let inflightPromise: Promise<CachedCatalogMemory> | null = null;

export function useCatalog() {
  const { catalogVersion } = useApp();
  const [data, setData] = useState<CachedCatalogMemory | null>(() =>
    memoryCatalog && memoryCatalog.version === catalogVersion ? memoryCatalog : null
  );
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    if (memoryCatalog && memoryCatalog.version === catalogVersion) {
      setData(memoryCatalog);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (!inflightPromise || memoryCatalog?.version !== catalogVersion) {
        inflightPromise = Promise.all([
          fetchChannels({ limit: 'all' }),
          fetchFilters()
        ]).then(([channelsRes, filtersRes]) => {
          const result: CachedCatalogMemory = {
            version: catalogVersion,
            channels: channelsRes.channels,
            countries: filtersRes.countries,
            categories: filtersRes.categories,
            languages: filtersRes.languages
          };
          memoryCatalog = result;
          return result;
        });
      }
      const loaded = await inflightPromise;
      setData(loaded);
    } catch (err) {
      inflightPromise = null;
      setError(
        err instanceof ApiError
          ? err
          : new ApiError('Unable to load channel catalog.', 'unknown')
      );
    } finally {
      inflightPromise = null;
      setLoading(false);
    }
  }, [catalogVersion]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    channels: data?.channels || [],
    countries: data?.countries || [],
    categories: data?.categories || [],
    languages: data?.languages || [],
    loading,
    error,
    reload: load
  };
}
