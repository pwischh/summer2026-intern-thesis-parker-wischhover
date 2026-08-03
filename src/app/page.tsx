"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import useSWR from "swr";
import { useFilterStore } from "@/store/filterStore";
import { useSelectionStore } from "@/store/selectionStore";
import Header from "@/components/layout/Header";
import MapView from "@/components/map/MapView";
import CompanyDrawer from "@/components/layout/CompanyDrawer";
import ReopenTab from "@/components/layout/ReopenTab";
import CompareModal from "@/components/modals/CompareModal";
import type { Asset } from "@/lib/types/Asset";
import type { CompanyListResponse } from "@/lib/types/Company";
import type { Filters } from "@/lib/types/Filters";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function buildAssetsUrl(filters: Filters): string | null {
  if (filters.companies.length === 0) return null;
  const p = new URLSearchParams();
  p.set("companies", filters.companies.join(","));
  if (filters.statuses.length > 0) p.set("statuses", filters.statuses.join(","));
  if (filters.energyTypes.length > 0) p.set("energy_types", filters.energyTypes.join(","));
  if (filters.oecdFilter !== "all") p.set("oecd", filters.oecdFilter);
  if (filters.sources.length > 0) p.set("sources", filters.sources.join(","));
  return `/api/assets?${p.toString()}`;
}

export default function DashboardPage() {
  const { filters, setCompanies, setStatuses, setEnergyTypes, setOecdFilter, setColorMode } = useFilterStore();
  const { selectedCompany, setSelectedCompany, clearSelection } = useSelectionStore();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const didInit = useRef(false);

  const { data: companiesData } = useSWR<CompanyListResponse>("/api/companies", fetcher);

  // All company slugs — used as the default "show everything" filter
  const allSlugs = useMemo(
    () => [...(companiesData?.majors ?? []), ...(companiesData?.others ?? [])].map((c) => c.slug),
    [companiesData]
  );

  // Default to all companies on first load
  useEffect(() => {
    if (allSlugs.length > 0 && !didInit.current) {
      didInit.current = true;
      setCompanies(allSlugs);
    }
  }, [allSlugs, setCompanies]);

  const assetsUrl = buildAssetsUrl(filters);
  const { data: assetsData } = useSWR<{ assets: Asset[] }>(assetsUrl, fetcher);

  const assets = assetsData?.assets ?? [];
  const majors = companiesData?.majors ?? [];
  const others = companiesData?.others ?? [];
  const allCompanies = [...majors, ...others];

  const handleSelectCompany = (slug: string) => {
    if (selectedCompany === slug) {
      // Toggle off — revert to all companies
      clearSelection();
      setCompanies(allSlugs);
      setDrawerOpen(false);
    } else {
      setSelectedCompany(slug);
      setCompanies([slug]);
      setDrawerOpen(true);
    }
  };

  const handleClearCompany = () => {
    clearSelection();
    setCompanies(allSlugs);
    setDrawerOpen(false);
  };

  // Close drawer if company is cleared from outside
  useEffect(() => {
    if (!selectedCompany) setDrawerOpen(false);
  }, [selectedCompany]);

  const selectedCompanyObj = allCompanies.find((c) => c.slug === selectedCompany) ?? null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-surface">
      <MapView assets={assets} colorMode={filters.colorMode} />

      <Header
        majors={majors}
        others={others}
        selectedCompany={selectedCompany}
        selectedEnergyTypes={filters.energyTypes}
        selectedStatuses={filters.statuses}
        oecdFilter={filters.oecdFilter}
        colorMode={filters.colorMode}
        onSelectCompany={handleSelectCompany}
        onClearCompany={handleClearCompany}
        onEnergyTypesChange={setEnergyTypes}
        onStatusesChange={setStatuses}
        onOecdFilterChange={setOecdFilter}
        onColorModeChange={setColorMode}
        onOpenCompare={() => setCompareOpen(true)}
      />

      {selectedCompanyObj && drawerOpen && (
        <CompanyDrawer
          company={selectedCompanyObj}
          onClose={() => setDrawerOpen(false)}
          onCompare={() => setCompareOpen(true)}
        />
      )}

      {selectedCompanyObj && !drawerOpen && (
        <ReopenTab
          companyName={selectedCompanyObj.canonical_name}
          onReopen={() => setDrawerOpen(true)}
        />
      )}

      {compareOpen && (
        <CompareModal
          companies={allCompanies}
          initialA={selectedCompany}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}
