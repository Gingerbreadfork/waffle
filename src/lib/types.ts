export interface WaffleDoc {
  id: string;
  title: string;
  snippet: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  path?: string;
  fileName?: string;
  diskContent?: string;
  // How the file stores its text, kept so saving writes it back the same way.
  eol?: '\n' | '\r\n';
  bom?: boolean;
  readTop?: number;
  cursor?: number;
}
