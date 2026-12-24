/**
 * `expo-file-system` sahtesi (setup.ts). Belgeler klasörü bellek içidir; başka yoldaki dosyalar
 * (seçilen fotoğraflar) var sayılır, `testFiles.missing` ile silinmiş gösterilebilir.
 */
const DOCUMENT_DIR = 'file:///document';
const documents = new Map<string, string>();
const missing = new Set<string>();

class File {
  readonly uri: string;
  readonly size = 123_456;
  constructor(...parts: (string | { readonly uri: string })[]) {
    this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
  }
  get exists(): boolean {
    if (this.uri.startsWith(`${DOCUMENT_DIR}/`)) return documents.has(this.uri);
    return !missing.has(this.uri);
  }
  create() {
    documents.set(this.uri, '');
  }
  write(text: string) {
    documents.set(this.uri, text);
  }
  text() {
    return Promise.resolve(documents.get(this.uri) ?? '');
  }
  delete() {
    documents.delete(this.uri);
  }
}

export const fileSystem = {
  File,
  Paths: { document: { uri: DOCUMENT_DIR }, cache: { uri: 'file:///cache' } },
};

export const testFiles = {
  read: (name: string): string | null => documents.get(`${DOCUMENT_DIR}/${name}`) ?? null,
  write: (name: string, text: string) => void documents.set(`${DOCUMENT_DIR}/${name}`, text),
  missing: (uri: string) => void missing.add(uri),
  reset() {
    documents.clear();
    missing.clear();
  },
};
