export const TERRITORIAL_RISK = {
	friendly: { label: 'Friendly side', premiumPercent: 0, crewPressure: 0 },
	frontline: { label: 'Front line', premiumPercent: 10, crewPressure: .2 },
	hostile: { label: 'Enemy side', premiumPercent: 25, crewPressure: .45 },
} as const;

export interface ContractRisk {
	readonly zone: keyof typeof TERRITORIAL_RISK;
	readonly hazardPay: number;
}

const hazardPayFor = function (zone: ContractRisk['zone'], basePay: number): number {
	return Math.round(basePay * TERRITORIAL_RISK[zone].premiumPercent / 100);
};

export const quoteContractRisk = function (employerLead: number, basePay: number): ContractRisk {
	const zone = employerLead >= 6 ? 'friendly' : employerLead <= -6 ? 'hostile' : 'frontline';
	return { zone, hazardPay: hazardPayFor(zone, basePay) };
};

export const isContractRisk = function (value: unknown, totalPay: number): value is ContractRisk {
	if (typeof value !== 'object' || value === null || !('zone' in value) || !('hazardPay' in value)) return false;
	const { zone, hazardPay } = value;
	return (zone === 'friendly' || zone === 'frontline' || zone === 'hostile')
		&& typeof hazardPay === 'number' && Number.isInteger(hazardPay) && hazardPay >= 0 && hazardPay <= totalPay
		&& hazardPay === hazardPayFor(zone, totalPay - hazardPay);
};
