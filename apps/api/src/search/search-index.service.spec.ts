import { errors } from '@elastic/elasticsearch';
import { testEnv } from '../test-env.js';
import type { ListingDocument } from './search-document.js';
import { INDEX_MAPPING_VERSION } from './search-index.js';
import { SearchIndexService } from './search-index.service.js';

const notFound = () =>
  new errors.ResponseError({
    statusCode: 404,
    body: { error: { type: 'index_not_found_exception' } },
    headers: {},
    warnings: null,
    meta: {} as never,
  });

function setup(env: Record<string, string> = {}) {
  const service = new SearchIndexService(testEnv(env));
  const client = service.client as unknown as Record<string, unknown> & {
    indices: Record<string, ReturnType<typeof vi.fn>>;
  };
  const indices = {
    getAlias: vi.fn(),
    getMapping: vi.fn(),
    create: vi.fn(async () => ({})),
    updateAliases: vi.fn(async () => ({})),
    get: vi.fn(async () => ({})),
    delete: vi.fn(async () => ({})),
    refresh: vi.fn(async () => ({})),
  };
  Object.defineProperty(client, 'indices', { value: indices });
  const bulk = vi.fn();
  Object.defineProperty(client, 'bulk', { value: bulk });
  return { service, indices, bulk };
}

const doc = { id: 'a' } as ListingDocument;

describe('dizin durumu', () => {
  it('takma adın dizini ve eşleme sürümü; yoksa null', async () => {
    const { service, indices } = setup();
    indices.getAlias!.mockResolvedValueOnce({ 'argus-listings-tr-1': {} });
    indices.getMapping!.mockResolvedValueOnce({
      'argus-listings-tr-1': { mappings: { _meta: { mappingVersion: INDEX_MAPPING_VERSION } } },
    });
    const state = await service.state('TR');
    expect(state).toEqual({ index: 'argus-listings-tr-1', mappingVersion: INDEX_MAPPING_VERSION });
    expect(service.needsRebuild(state)).toBe(false);
    expect(service.needsRebuild({ index: 'x', mappingVersion: null })).toBe(true);

    indices.getAlias!.mockRejectedValueOnce(notFound());
    expect(await service.state('TR')).toEqual({ index: null, mappingVersion: null });
    expect(service.needsRebuild({ index: null, mappingVersion: null })).toBe(true);

    indices.getAlias!.mockResolvedValueOnce({});
    expect(await service.state('BG')).toEqual({ index: null, mappingVersion: null });

    indices.getAlias!.mockRejectedValueOnce(new Error('connection refused'));
    await expect(service.state('TR')).rejects.toThrow('connection refused');
  });

  it('yeni dizin: önekli ad, kopya sayısı ortamdan', async () => {
    const { service, indices } = setup({
      SEARCH_INDEX_PREFIX: 'argus-test',
      SEARCH_INDEX_REPLICAS: '1',
    });
    const name = await service.createIndex('BG', new Date('2026-12-08T00:00:00.000Z'));
    expect(name).toBe('argus-test-listings-bg-20261208000000000');
    expect(indices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        index: name,
        settings: { index: expect.objectContaining({ number_of_replicas: 1 }) },
      }),
    );
  });

  it('takma ad tek işlemde taşınır, eski dizinler silinir', async () => {
    const { service, indices } = setup();
    indices.getAlias!.mockResolvedValueOnce({ 'argus-listings-tr-1': {} });
    indices.getMapping!.mockResolvedValueOnce({ 'argus-listings-tr-1': { mappings: {} } });
    indices.get!.mockResolvedValueOnce({ 'argus-listings-tr-1': {}, 'argus-listings-tr-2': {} });
    await service.swapAlias('TR', 'argus-listings-tr-2');
    expect(indices.updateAliases).toHaveBeenCalledWith({
      actions: [
        { remove: { index: 'argus-listings-tr-1', alias: 'argus-listings-tr' } },
        { add: { index: 'argus-listings-tr-2', alias: 'argus-listings-tr', is_write_index: true } },
      ],
    });
    expect(indices.delete).toHaveBeenCalledWith({ index: ['argus-listings-tr-1'] });
    // Yeni dizin, takma ad taşınmadan önce aranabilir olur.
    expect(indices.refresh).toHaveBeenCalledWith({ index: 'argus-listings-tr-2' });
    expect(indices.refresh!.mock.invocationCallOrder[0]).toBeLessThan(
      indices.updateAliases!.mock.invocationCallOrder[0]!,
    );

    // İlk kurulum: kaldırılacak takma ad ve silinecek dizin yok.
    indices.getAlias!.mockRejectedValueOnce(notFound());
    indices.get!.mockResolvedValueOnce({ 'argus-listings-tr-3': {} });
    indices.delete!.mockClear();
    await service.swapAlias('TR', 'argus-listings-tr-3');
    expect(indices.updateAliases).toHaveBeenLastCalledWith({
      actions: [
        { add: { index: 'argus-listings-tr-3', alias: 'argus-listings-tr', is_write_index: true } },
      ],
    });
    expect(indices.delete).not.toHaveBeenCalled();

    await service.dropIndex('argus-listings-tr-3');
    await service.refresh('TR');
    expect(indices.refresh).toHaveBeenCalledWith({ index: 'argus-listings-tr' });
  });
});

describe('toplu yazma', () => {
  it('sürümlü yaz ve sil; çakışma ve olmayan belge hata sayılmaz', async () => {
    const { service, bulk } = setup();
    expect((await service.bulk('idx', [])).failed.size).toBe(0);
    expect(bulk).not.toHaveBeenCalled();

    bulk.mockResolvedValueOnce({ errors: false, items: [] });
    await service.bulk(
      'idx',
      [
        { action: 'index', document: doc, version: 7n },
        { action: 'delete', id: 'b', version: 8n },
      ],
      { refresh: true },
    );
    expect(bulk).toHaveBeenCalledWith({
      operations: [
        { index: { _index: 'idx', _id: 'a', version: 7, version_type: 'external_gte' } },
        doc,
        { delete: { _index: 'idx', _id: 'b', version: 8, version_type: 'external_gte' } },
      ],
      refresh: 'wait_for',
    });

    bulk.mockResolvedValueOnce({
      errors: true,
      items: [
        { index: { _id: 'a', status: 409, error: { type: 'version_conflict_engine_exception' } } },
        { delete: { _id: 'b', status: 404, error: { type: 'not_found' } } },
        {
          index: {
            _id: 'c',
            status: 400,
            error: { type: 'mapper_parsing_exception', reason: 'x' },
          },
        },
        { index: { status: 400, error: { type: 'illegal_argument_exception' } } },
        { index: { _id: 'd', status: 201 } },
      ],
    });
    const { failed } = await service.bulk('idx', [{ action: 'index', document: doc, version: 1n }]);
    expect([...failed]).toEqual([
      ['c', 'mapper_parsing_exception: x'],
      ['?', 'illegal_argument_exception: '],
    ]);
  });

  it('API anahtarıyla bağlanır; kapanışta istemci kapanır', async () => {
    const { service } = setup({ ELASTICSEARCH_API_KEY: 'secret-key' });
    const close = vi.spyOn(service.client, 'close').mockResolvedValue(undefined);
    await service.onModuleDestroy();
    expect(close).toHaveBeenCalled();
  });
});
