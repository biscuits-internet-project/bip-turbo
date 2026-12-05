import type { TourDate } from "@bip/domain";
import { Card } from "~/components/ui/card";
import { useSerializedLoaderData } from "~/hooks/use-serialized-loader-data";
import { publicLoader } from "~/lib/base-loaders";
import { logger } from "~/lib/logger";
import { getTourDatesMeta, getTourDatesStructuredData } from "~/lib/seo";
import { services } from "~/server/services";

interface LoaderData {
  tourDates: TourDate[];
}

export const loader = publicLoader<LoaderData>(async () => {
  const fetched = await services.tourDatesService.getTourDates();
  const tourDates = Array.isArray(fetched) ? fetched : [];

  logger.info("Tour dates loaded", { count: tourDates.length });

  return { tourDates };
});

export function meta({ data }: { data?: LoaderData }) {
  return getTourDatesMeta(data?.tourDates ?? []);
}

export default function TourDates() {
  const { tourDates = [] } = useSerializedLoaderData<LoaderData>();
  const dates = Array.isArray(tourDates) ? tourDates : [];

  return (
    <div>
      {dates.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: getTourDatesStructuredData(dates) }} />
      )}
      <div className="space-y-6 md:space-y-8">
        <div>
          <h1 className="page-heading">TOUR DATES</h1>
        </div>

        <Card>
          <div className="relative overflow-x-auto">
            <table className="w-full text-md">
              <thead>
                <tr className="text-left text-sm text-content-text-secondary border-b">
                  <th className="p-4">Date</th>
                  <th className="p-4">Venue</th>
                  <th className="p-4">Address</th>
                  <th className="p-4">Tickets</th>
                </tr>
              </thead>
              <tbody>
                {dates.map((td: TourDate) => (
                  <tr key={td.formattedStartDate + td.venueName} className="border-b">
                    <td className="p-4 text-content-text-primary">
                      {td.formattedStartDate === td.formattedEndDate
                        ? td.formattedStartDate
                        : `${td.formattedStartDate} - ${td.formattedEndDate}`}
                    </td>
                    <td className="p-4 text-brand-primary font-medium">{td.venueName}</td>
                    <td className="p-4 text-content-text-secondary">{td.address}</td>
                    <td className="p-4">
                      {td.isSoldOut ? (
                        <span className="text-content-text-tertiary">Sold out</span>
                      ) : (
                        <a
                          href={td.ticketUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brand-primary hover:text-brand-secondary hover:underline"
                        >
                          Tickets
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
