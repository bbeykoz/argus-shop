import { Card } from '@argus/ui';
import type { ReactNode } from 'react';

export interface CountRow {
  readonly key: string;
  readonly label: string;
  readonly values: readonly (number | null)[];
}

/** Sayı tablosu: ilk sütun etiket, diğerleri sağa yaslı sayılar (ADR-0065). */
export function CountTable({
  title,
  description,
  columns,
  rows,
  number,
  empty,
  footer,
  testId,
}: {
  readonly title: string;
  readonly description?: string;
  readonly columns: readonly string[];
  readonly rows: readonly CountRow[];
  readonly number: (value: number) => string;
  readonly empty: string;
  readonly footer?: ReactNode;
  readonly testId: string;
}) {
  return (
    <Card className="flex flex-col gap-3" data-testid={testId}>
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={
                    index === 0 ? 'py-1 pr-3 font-medium' : 'py-1 pr-3 text-right font-medium'
                  }
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                className="border-b last:border-0"
                data-testid={`${testId}-${row.key}`}
              >
                <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                  {row.label}
                </th>
                {row.values.map((value, index) => (
                  <td key={index} className="py-1.5 pr-3 text-right tabular-nums">
                    {value === null ? empty : number(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer ? <div className="text-sm text-muted-foreground">{footer}</div> : null}
    </Card>
  );
}
