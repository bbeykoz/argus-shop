# Elasticsearch + ICU eklentisi (ADR-0003, ADR-0019): Kiril↔Latin dönüşümü ve Unicode katlama.
# Eş anlamlılar imaja kopyalanır; değişince imaj yeniden kurulur ve arama analizörleri
# `POST /<dizin>/_reload_search_analyzers` ile yenilenir (dizin yeniden kurulmaz).
FROM elasticsearch:9.5.7
RUN bin/elasticsearch-plugin install --batch analysis-icu
COPY --chown=elasticsearch:root synonyms/ /usr/share/elasticsearch/config/synonyms/
# Zincirlenen `synonym_graph` filtreleri birbirinin çıktısını okuyamaz: diller tek dosyada.
RUN cat config/synonyms/tr.txt config/synonyms/bg.txt config/synonyms/en.txt \
      > config/synonyms/all.txt
