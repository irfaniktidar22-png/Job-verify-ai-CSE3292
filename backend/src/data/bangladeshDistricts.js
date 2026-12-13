const DIVISIONS = [
  {
    division: 'Dhaka',
    districts: [
      { name: 'Dhaka', code: 'DHK', hub: 'IT, Banking, Corporate HQ & Govt' },
      { name: 'Faridpur', code: 'FRD', hub: 'Agro-processing & Regional Trade' },
      { name: 'Gazipur', code: 'GZP', hub: 'RMG, Textiles & Hi-Tech Park' },
      { name: 'Gopalganj', code: 'GPL', hub: 'Public Admin & Agro Services' },
      { name: 'Kishoreganj', code: 'KSH', hub: 'Fisheries, Agro & Microfinance' },
      { name: 'Madaripur', code: 'MDR', hub: 'Logistics & SME Commerce' },
      { name: 'Manikganj', code: 'MNK', hub: 'Manufacturing & Power Sector' },
      { name: 'Munshiganj', code: 'MNS', hub: 'Industrial, Cement & Logistics' },
      { name: 'Narayanganj', code: 'NRG', hub: 'Knitwear, RMG & River Port' },
      { name: 'Narsingdi', code: 'NRS', hub: 'Textiles, Handloom & Power' },
      { name: 'Rajbari', code: 'RJB', hub: 'Rail Hub & Agro-Commerce' },
      { name: 'Shariatpur', code: 'SHR', hub: 'Bridge Corridor & SMEs' },
      { name: 'Tangail', code: 'TNG', hub: 'Textiles, NGO & Education' },
    ],
  },
  {
    division: 'Chattogram',
    districts: [
      { name: 'Bandarban', code: 'BDB', hub: 'Tourism, NGO & Hill Agro' },
      { name: 'Brahmanbaria', code: 'BRB', hub: 'Gas Fields, Power & Trade' },
      { name: 'Chandpur', code: 'CHD', hub: 'River Port, Fisheries & Retail' },
      { name: 'Chattogram', code: 'CTG', hub: 'Seaport, Banking, Steel & EPZ' },
      { name: "Cox's Bazar", code: 'CXB', hub: 'Hospitality, NGO & Marine Hub' },
      { name: 'Cumilla', code: 'CML', hub: 'EPZ, Education & Remittance' },
      { name: 'Feni', code: 'FEN', hub: 'Commercial Corridor & SMEs' },
      { name: 'Khagrachhari', code: 'KHG', hub: 'Agro-Forestry & Eco-Tourism' },
      { name: 'Lakshmipur', code: 'LKS', hub: 'Agro-Trade & Fisheries' },
      { name: 'Noakhali', code: 'NKL', hub: 'Coastal Trade, EdTech & NGO' },
      { name: 'Rangamati', code: 'RGM', hub: 'Hydro Power, Tourism & NGOs' },
    ],
  },
  {
    division: 'Rajshahi',
    districts: [
      { name: 'Bogura', code: 'BGR', hub: 'Light Engineering & Agro Hub' },
      { name: 'Chapainawabganj', code: 'CPN', hub: 'Land Port & Horticulture' },
      { name: 'Joypurhat', code: 'JYP', hub: 'Agro-Processing & Poultry' },
      { name: 'Naogaon', code: 'NOG', hub: 'Rice Milling & Agro-Supply' },
      { name: 'Natore', code: 'NTR', hub: 'Food Processing & Sugar Mills' },
      { name: 'Pabna', code: 'PBN', hub: 'Pharma, Power Plant & Weaving' },
      { name: 'Rajshahi', code: 'RAJ', hub: 'Education, IT Park & Silk' },
      { name: 'Sirajganj', code: 'SRJ', hub: 'Economic Zone & Handloom' },
    ],
  },
  {
    division: 'Khulna',
    districts: [
      { name: 'Bagerhat', code: 'BGH', hub: 'Mongla Port, EPZ & Aquaculture' },
      { name: 'Chuadanga', code: 'CHD2', hub: 'Cross-Border Agro & Retail' },
      { name: 'Jashore', code: 'JSR', hub: 'Software Tech Park & Benapole' },
      { name: 'Jhenaidah', code: 'JHN', hub: 'Agro-Commerce & Microfinance' },
      { name: 'Khulna', code: 'KHL', hub: 'Shipbuilding, Jute & Seafood' },
      { name: 'Kushtia', code: 'KST', hub: 'Manufacturing, Tobacco & Textile' },
      { name: 'Magura', code: 'MGR', hub: 'Regional SME & Agro Trade' },
      { name: 'Meherpur', code: 'MHR', hub: 'Agro-Tech & Livestock' },
      { name: 'Narail', code: 'NRL', hub: 'SME & Rural Banking' },
      { name: 'Satkhira', code: 'STK', hub: 'Shrimp Export & Sundarbans' },
    ],
  },
  {
    division: 'Barishal',
    districts: [
      { name: 'Barguna', code: 'BRG', hub: 'Fisheries & Coastal NGOs' },
      { name: 'Barishal', code: 'BRS', hub: 'River Logistics, Pharma & Edu' },
      { name: 'Bhola', code: 'BHL', hub: 'Natural Gas & Island Trade' },
      { name: 'Jhalokati', code: 'JHL', hub: 'SME Trading & Agro' },
      { name: 'Patuakhali', code: 'PTK', hub: 'Payra Port & Power Hub' },
      { name: 'Pirojpur', code: 'PRP', hub: 'Timber, Agro & Fisheries' },
    ],
  },
  {
    division: 'Sylhet',
    districts: [
      { name: 'Habiganj', code: 'HBG', hub: 'Industrial Parks, Gas & Tea' },
      { name: 'Moulvibazar', code: 'MLB', hub: 'Tea Estates & Eco-Hospitality' },
      { name: 'Sunamganj', code: 'SNG', hub: 'Limestone, Fisheries & NGOs' },
      { name: 'Sylhet', code: 'SYL', hub: 'IT Park, Energy & Remittance' },
    ],
  },
  {
    division: 'Rangpur',
    districts: [
      { name: 'Dinajpur', code: 'DNJ', hub: 'Mining, Power & Rice Processing' },
      { name: 'Gaibandha', code: 'GBN', hub: 'NGOs, Solar & Agro-Trade' },
      { name: 'Kurigram', code: 'KRG', hub: 'Development NGOs & River Trade' },
      { name: 'Lalmonirhat', code: 'LLM', hub: 'Aviation Edu & Border Trade' },
      { name: 'Nilphamari', code: 'NLP', hub: 'Uttara EPZ & Light Industry' },
      { name: 'Panchagarh', code: 'PCG', hub: 'Tea, Land Port & Logistics' },
      { name: 'Rangpur', code: 'RNG', hub: 'Tobacco, Agro-Tech & Education' },
      { name: 'Thakurgaon', code: 'TKG', hub: 'Agro-Processing & Solar' },
    ],
  },
  {
    division: 'Mymensingh',
    districts: [
      { name: 'Jamalpur', code: 'JML', hub: 'Economic Zone & Handicrafts' },
      { name: 'Mymensingh', code: 'MYM', hub: 'Agri-University, Healthcare & IT' },
      { name: 'Netrokona', code: 'NTK', hub: 'Fisheries & Rural Enterprise' },
      { name: 'Sherpur', code: 'SHP', hub: 'Border Agro & Rice Mills' },
    ],
  },
];

const ALL_DISTRICTS = DIVISIONS.flatMap((group) =>
  group.districts.map((item) => ({
    ...item,
    division: group.division,
  }))
);

const DISTRICT_MAP = new Map(
  ALL_DISTRICTS.map((d) => [d.name.toLowerCase(), d])
);

function findDistrict(name) {
  if (!name || typeof name !== 'string') return null;
  return DISTRICT_MAP.get(name.trim().toLowerCase()) || null;
}

function isValidBangladeshDistrict(name) {
  return Boolean(findDistrict(name));
}

module.exports = {
  DIVISIONS,
  ALL_DISTRICTS,
  TOTAL_DISTRICTS: ALL_DISTRICTS.length,
  findDistrict,
  isValidBangladeshDistrict,
};
