import type { CatalogPage } from '@wiki-forge/catalog';
import { Button } from '../../components/ui/Button';

interface CatalogPaginationProps {
  readonly page: CatalogPage;
  readonly onPageChange: (page: number) => void;
}

export function CatalogPagination({ page, onPageChange }: CatalogPaginationProps) {
  if (page.total === 0) return null;

  const pageCount = Math.ceil(page.total / page.pageSize);
  const rangeStart = page.products.length === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const rangeEnd = page.products.length === 0 ? 0 : rangeStart + page.products.length - 1;

  return (
    <div className="catalog-pagination">
      <p className="catalog-pagination__range">
        {rangeStart}-{rangeEnd} of {page.total}
      </p>
      <nav aria-label="Pagination" className="catalog-pagination__controls">
        <Button
          aria-label="Previous page"
          disabled={page.page <= 1}
          onClick={() => {
            onPageChange(page.page - 1);
          }}
          size="compact"
          variant="secondary"
        >
          Previous
        </Button>
        <span aria-current="page" className="catalog-pagination__current">
          Page {page.page} of {pageCount}
        </span>
        <Button
          aria-label="Next page"
          disabled={page.page >= pageCount}
          onClick={() => {
            onPageChange(page.page + 1);
          }}
          size="compact"
          variant="secondary"
        >
          Next
        </Button>
      </nav>
    </div>
  );
}
