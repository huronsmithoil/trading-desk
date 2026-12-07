"""Strict Geographic Origin Normalizer & Incoterms 2020 Facility Compatibility Matrix (from ArgusFK_2)."""
from __future__ import annotations

import re
from typing import Any, Optional

# Complete physical hub, wellhead, pipeline & refinery master catalog matching ArgusFK_2
MASTER_WELLS_PORTS_REFINERIES: dict[str, dict[str, Any]] = {
    # --- WELLHEADS & PRODUCING BASINS (EXW / FCA) ---
    "WELL_PERMIAN_MIDLAND": {
        "id": "WELL_PERMIAN_MIDLAND",
        "name": "Permian Basin Wellhead Midland / Delaware (Texas/NM)",
        "facility_type": "Wellhead / Producing Basin (EXW)",
        "operator": "ExxonMobil, Chevron, ConocoPhillips, Occidental, Diamondback",
        "city": "Midland / Odessa",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 6200000,
        "lat": 31.9973,
        "lon": -102.0779,
        "fob_diff_usd_bbl": -1.25,
        "modes": ["pipeline", "truck"],
    },
    "WELL_EAGLE_FORD_STX": {
        "id": "WELL_EAGLE_FORD_STX",
        "name": "Eagle Ford Basin Wellhead (Karnes / DeWitt, South Texas)",
        "facility_type": "Wellhead / Producing Basin (EXW)",
        "operator": "EOG Resources, ConocoPhillips, Marathon Oil, Devon Energy",
        "city": "Karnes City / Gardendale",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 1150000,
        "lat": 28.8850,
        "lon": -97.9008,
        "fob_diff_usd_bbl": -0.80,
        "modes": ["pipeline", "truck"],
    },
    "WELL_BAKKEN_WILLISTON": {
        "id": "WELL_BAKKEN_WILLISTON",
        "name": "Williston Basin Wellhead / Bakken Hub Clearbrook (ND/MN)",
        "facility_type": "Wellhead / Producing Basin (EXW)",
        "operator": "Continental Resources, Chevron (Hess), Chord Energy, Enbridge",
        "city": "Williston / Clearbrook",
        "state": "North Dakota",
        "country": "United States",
        "capacity_bpd": 1250000,
        "lat": 47.6952,
        "lon": -95.4305,
        "fob_diff_usd_bbl": -1.10,
        "modes": ["pipeline", "truck"],
    },
    "WELL_MISSISSIPPI_NATCHEZ": {
        "id": "WELL_MISSISSIPPI_NATCHEZ",
        "name": "Mississippi Interior Basin Wellhead (Natchez / Heidelberg)",
        "facility_type": "Wellhead / Producing Basin (EXW)",
        "operator": "Ergon Oil Purchasing, Plains Marketing, Denbury",
        "city": "Natchez / Laurel",
        "state": "Mississippi",
        "country": "United States",
        "capacity_bpd": 85000,
        "lat": 31.5604,
        "lon": -91.4032,
        "fob_diff_usd_bbl": -1.50,
        "modes": ["truck", "pipeline", "marine_barge"],
    },
    "WELL_SJV_MIDWAY_SUNSET": {
        "id": "WELL_SJV_MIDWAY_SUNSET",
        "name": "San Joaquin Valley Wellhead / Midway-Sunset & Kern River (CA)",
        "facility_type": "Wellhead / Producing Basin (EXW)",
        "operator": "California Resources Corp, Chevron, Berry Corp",
        "city": "Bakersfield / Taft",
        "state": "California",
        "country": "United States",
        "capacity_bpd": 320000,
        "lat": 35.1425,
        "lon": -119.4564,
        "fob_diff_usd_bbl": -2.10,
        "modes": ["pipeline", "truck"],
    },
    "WELL_ROCKIES_GUERNSEY": {
        "id": "WELL_ROCKIES_GUERNSEY",
        "name": "DJ Niobrara & Powder River Wellhead (Guernsey Hub, WY/CO)",
        "facility_type": "Wellhead / Basin Hub (EXW/FCA)",
        "operator": "Occidental, Civitas, Devon, Tallgrass Pony Express",
        "city": "Guernsey / Weld County",
        "state": "Wyoming / Rockies",
        "country": "United States",
        "capacity_bpd": 780000,
        "lat": 42.2697,
        "lon": -104.7416,
        "fob_diff_usd_bbl": -1.65,
        "modes": ["pipeline", "truck"],
    },
    # --- PIPELINE HUBS & STORAGE TERMINALS (FCA / CPT / CIP) ---
    "HUB_CUSHING_OK": {
        "id": "HUB_CUSHING_OK",
        "name": "Cushing NYMEX Hub Storage & Terminal (Oklahoma)",
        "facility_type": "Pipeline Hub (FCA)",
        "operator": "Enbridge, Enterprise Products, Plains All American, Magellan",
        "city": "Cushing",
        "state": "Oklahoma",
        "country": "United States",
        "capacity_bpd": 3500000,
        "lat": 35.9798,
        "lon": -96.7678,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["pipeline", "truck"],
    },
    "COLONIAL_COLLINS": {
        "id": "COLONIAL_COLLINS",
        "name": "Collins Pipeline Injection Terminal (Colonial Line 1 & 2, MS)",
        "facility_type": "Pipeline Hub (FCA)",
        "operator": "Colonial Pipeline Co., Chevron, Marathon, ExxonMobil",
        "city": "Collins",
        "state": "Mississippi",
        "country": "United States",
        "capacity_bpd": 2500000,
        "lat": 31.6443,
        "lon": -89.5559,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["pipeline", "truck"],
    },
    "HUB_MONT_BELVIEU_TX": {
        "id": "HUB_MONT_BELVIEU_TX",
        "name": "Mont Belvieu NGL Caverns & Fractionation Header (Texas)",
        "facility_type": "Pipeline Hub & Cavern Storage (FCA/RACK)",
        "operator": "Enterprise Products, Targa Resources, Lone Star NGL, ONEOK",
        "city": "Mont Belvieu",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 4200000,
        "lat": 29.8458,
        "lon": -94.8908,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["pipeline", "truck"],
    },
    "HUB_HENRY_HUB_LA": {
        "id": "HUB_HENRY_HUB_LA",
        "name": "Sabine Pipe Line Henry Hub Interconnect (Erath, Louisiana)",
        "facility_type": "Pipeline Hub (FCA)",
        "operator": "Sabine Pipe Line LLC, EnLink, Kinder Morgan, Cheniere",
        "city": "Erath",
        "state": "Louisiana",
        "country": "United States",
        "capacity_bpd": 1800000,
        "lat": 29.9558,
        "lon": -92.0379,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["pipeline"],
    },
    "HUB_ST_JAMES_LOOP": {
        "id": "HUB_ST_JAMES_LOOP",
        "name": "St. James Capline & Clovelly LOOP Deepwater Port (Louisiana)",
        "facility_type": "Port / Pipeline Hub (FCA/FOB)",
        "operator": "LOOP LLC, Plains All American, Shell Pipeline, Enterprise",
        "city": "St. James / Port Fourchon",
        "state": "Louisiana",
        "country": "United States",
        "capacity_bpd": 1800000,
        "lat": 30.0074,
        "lon": -90.8732,
        "fob_diff_usd_bbl": 0.35,
        "modes": ["pipeline", "marine_barge", "ocean_tanker", "truck"],
    },
    "HUB_HARDISTY_ALBERTA": {
        "id": "HUB_HARDISTY_ALBERTA",
        "name": "Athabasca Oil Sands Wellhead & Hardisty Hub (Alberta, Canada)",
        "facility_type": "Wellhead / Pipeline Hub (EXW/FCA)",
        "operator": "Cenovus Energy, CNRL, Suncor, Imperial Oil, Enbridge Mainline",
        "city": "Hardisty / Fort McMurray",
        "state": "Alberta",
        "country": "Canada",
        "capacity_bpd": 3200000,
        "lat": 52.6567,
        "lon": -111.2989,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["pipeline", "truck"],
    },
    "HUB_EDMONTON_TMX": {
        "id": "HUB_EDMONTON_TMX",
        "name": "Edmonton Terminal & Trans Mountain TMX Origin (Alberta, Canada)",
        "facility_type": "Pipeline Hub / Synthetics (FCA)",
        "operator": "Suncor Syncrude, Imperial Oil, Trans Mountain Corp, Pembina",
        "city": "Edmonton",
        "state": "Alberta",
        "country": "Canada",
        "capacity_bpd": 1400000,
        "lat": 53.5461,
        "lon": -113.4938,
        "fob_diff_usd_bbl": 0.25,
        "modes": ["pipeline", "truck"],
    },
    "PORT_VANCOUVER_WESTRIDGE": {
        "id": "PORT_VANCOUVER_WESTRIDGE",
        "name": "Westridge Marine Terminal Burnaby (Vancouver, Canada)",
        "facility_type": "Marine Cargo Port (FOB)",
        "operator": "Trans Mountain Pipeline (TMX Marine), Suncor, Cenovus",
        "city": "Burnaby / Vancouver",
        "state": "British Columbia",
        "country": "Canada",
        "capacity_bpd": 890000,
        "lat": 49.2889,
        "lon": -122.9519,
        "fob_diff_usd_bbl": 2.40,
        "modes": ["ocean_tanker", "marine_barge", "pipeline"],
    },
    # --- US MARINE PORTS & MEGA-REFINERIES (FOB / CIF / RACK / DAP / DDP) ---
    "PORT_HOUSTON_MEH": {
        "id": "PORT_HOUSTON_MEH",
        "name": "Port of Houston Ship Channel / MEH & Enterprise Terminal (TX)",
        "facility_type": "Marine Export Terminal (FOB)",
        "operator": "Enterprise Products, ONEOK (Magellan), Vitol, Trafigura",
        "city": "Houston",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 2800000,
        "lat": 29.7424,
        "lon": -95.2789,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "VALERO_CORPUS_CHRISTI": {
        "id": "VALERO_CORPUS_CHRISTI",
        "name": "Port of Corpus Christi / Ingleside VLCC & Valero Refinery (TX)",
        "facility_type": "Marine Terminal & Refinery (FOB/RACK)",
        "operator": "Valero Refining Co., Enbridge Ingleside, Flint Hills",
        "city": "Corpus Christi",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 370000,
        "lat": 27.8175,
        "lon": -97.4336,
        "fob_diff_usd_bbl": -0.15,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "DEER_PARK_PEMEX": {
        "id": "DEER_PARK_PEMEX",
        "name": "Deer Park Marine Terminal & Refinery (Houston Ship Channel, TX)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/Rack)",
        "operator": "PMI / Pemex Deer Park Refining",
        "city": "Deer Park / Houston",
        "state": "Texas",
        "country": "United States",
        "capacity_bpd": 312000,
        "lat": 29.7153,
        "lon": -95.1278,
        "fob_diff_usd_bbl": 0.10,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "CHEVRON_PASCAGOULA": {
        "id": "CHEVRON_PASCAGOULA",
        "name": "Pascagoula Marine Terminal & Mega-Refinery (Chevron, MS)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/Rack)",
        "operator": "Chevron Products Co.",
        "city": "Pascagoula",
        "state": "Mississippi",
        "country": "United States",
        "capacity_bpd": 369000,
        "lat": 30.3444,
        "lon": -88.5033,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "MARATHON_GARYVILLE": {
        "id": "MARATHON_GARYVILLE",
        "name": "Garyville River Terminal & Mega-Refinery (Marathon, LA)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/Rack)",
        "operator": "Marathon Petroleum Corp.",
        "city": "Garyville",
        "state": "Louisiana",
        "country": "United States",
        "capacity_bpd": 596000,
        "lat": 30.0558,
        "lon": -90.6223,
        "fob_diff_usd_bbl": -0.10,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "EXXON_BATON_ROUGE": {
        "id": "EXXON_BATON_ROUGE",
        "name": "Baton Rouge Marine Terminal & Mega-Refinery (ExxonMobil, LA)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/Rack)",
        "operator": "ExxonMobil Refining & Supply",
        "city": "Baton Rouge",
        "state": "Louisiana",
        "country": "United States",
        "capacity_bpd": 520000,
        "lat": 30.4515,
        "lon": -91.1871,
        "fob_diff_usd_bbl": 0.05,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "ERGON_VICKSBURG": {
        "id": "ERGON_VICKSBURG",
        "name": "Vicksburg River Terminal & Refinery (Ergon, Mississippi)",
        "facility_type": "Refinery & River Port (FOB/Rack)",
        "operator": "Ergon Refining Inc.",
        "city": "Vicksburg",
        "state": "Mississippi",
        "country": "United States",
        "capacity_bpd": 25000,
        "lat": 32.2857,
        "lon": -90.8931,
        "fob_diff_usd_bbl": 0.30,
        "modes": ["truck", "pipeline", "marine_barge"],
    },
    "HUNT_TUSCALOOSA": {
        "id": "HUNT_TUSCALOOSA",
        "name": "Tuscaloosa Refinery & Dispatch Terminal (Hunt Refining, AL)",
        "facility_type": "Inland Refinery (FCA/Rack)",
        "operator": "Hunt Refining Co.",
        "city": "Tuscaloosa",
        "state": "Alabama",
        "country": "United States",
        "capacity_bpd": 72000,
        "lat": 33.1979,
        "lon": -87.5458,
        "fob_diff_usd_bbl": 0.40,
        "modes": ["truck", "pipeline", "marine_barge"],
    },
    "PORT_EVERGLADES_FL": {
        "id": "PORT_EVERGLADES_FL",
        "name": "Port Everglades Marine Terminal (Fort Lauderdale / Miami, FL)",
        "facility_type": "Marine Port & Wholesale Rack (CIF/Rack)",
        "operator": "Buckeye Partners, TransMontaigne, Citgo, Chevron",
        "city": "Fort Lauderdale / Miami",
        "state": "Florida",
        "country": "United States",
        "capacity_bpd": 450000,
        "lat": 26.0886,
        "lon": -80.1264,
        "fob_diff_usd_bbl": 1.25,
        "modes": ["ocean_tanker", "marine_barge", "truck"],
    },
    "PORT_NYH_LINDEN": {
        "id": "PORT_NYH_LINDEN",
        "name": "New York Harbor Marine Terminal / Linden Bayway (NJ/NY)",
        "facility_type": "Marine Port & Pipeline Terminus (FOB/CIF/Rack)",
        "operator": "Phillips 66 Bayway, Buckeye NYH, IMTT Bayonne, PBF",
        "city": "Linden / New York Harbor",
        "state": "New Jersey / NYH",
        "country": "United States",
        "capacity_bpd": 950000,
        "lat": 40.6220,
        "lon": -74.2446,
        "fob_diff_usd_bbl": 0.85,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "PORT_LA_LONG_BEACH": {
        "id": "PORT_LA_LONG_BEACH",
        "name": "Port of Long Beach / Los Angeles & El Segundo Refineries (CA)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/Rack)",
        "operator": "Marathon Carson, Chevron El Segundo, PBF Torrance, Valero",
        "city": "Los Angeles / Long Beach",
        "state": "California",
        "country": "United States",
        "capacity_bpd": 1050000,
        "lat": 33.7542,
        "lon": -118.2165,
        "fob_diff_usd_bbl": 1.60,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "HUB_CHICAGO_WHITING": {
        "id": "HUB_CHICAGO_WHITING",
        "name": "Chicago / Whiting BP Refining Complex & Wood River (IL/IN)",
        "facility_type": "Mega-Refinery & Pipeline Hub (FCA/Rack)",
        "operator": "BP Whiting, ExxonMobil Joliet, Phillips 66 Wood River",
        "city": "Chicago / Whiting",
        "state": "Illinois",
        "country": "United States",
        "capacity_bpd": 920000,
        "lat": 41.6798,
        "lon": -87.4945,
        "fob_diff_usd_bbl": 0.45,
        "modes": ["pipeline", "truck", "marine_barge"],
    },
    # --- INTERNATIONAL PORTS & PRODUCING BASINS ---
    "PORT_PUERTO_JOSE_VE": {
        "id": "PORT_PUERTO_JOSE_VE",
        "name": "Jose Cryogenic Marine Terminal & Orinoco Belt Wellheads (VE)",
        "facility_type": "Marine Port & Producing Basin (EXW/FOB)",
        "operator": "PDVSA, Chevron Global Trading (Petropiar / Petroboscán), Repsol",
        "city": "Barcelona / Puerto La Cruz",
        "state": "Anzoátegui",
        "country": "Venezuela",
        "capacity_bpd": 850000,
        "lat": 10.0833,
        "lon": -64.8333,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline"],
    },
    "PORT_AMUAY_CARDON_VE": {
        "id": "PORT_AMUAY_CARDON_VE",
        "name": "Paraguaná Marine Terminal & Amuay/Cardón Refinery (VE)",
        "facility_type": "Marine Terminal & Refinery (FOB/Rack)",
        "operator": "PDVSA CRP",
        "city": "Punto Fijo",
        "state": "Falcón",
        "country": "Venezuela",
        "capacity_bpd": 450000,
        "lat": 11.7450,
        "lon": -70.2130,
        "fob_diff_usd_bbl": 0.25,
        "modes": ["ocean_tanker"],
    },
    "DOS_BOCAS_OLMECA": {
        "id": "DOS_BOCAS_OLMECA",
        "name": "Dos Bocas Port / Cayo Arcas Offshore & Olmeca Refinery (MX)",
        "facility_type": "Marine Port, Offshore Wellhead & Refinery (EXW/FOB)",
        "operator": "Petróleos Mexicanos (Pemex PEP / PMI Comercio Internacional)",
        "city": "Paraíso / Ciudad del Carmen",
        "state": "Tabasco",
        "country": "Mexico",
        "capacity_bpd": 1100000,
        "lat": 18.4239,
        "lon": -93.2081,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "truck"],
    },
    "PORT_PAJARITOS_SALINA_MX": {
        "id": "PORT_PAJARITOS_SALINA_MX",
        "name": "Pajaritos Gulf Port (Coatzacoalcos) & Salina Cruz Port (MX)",
        "facility_type": "Marine Export Terminal (FOB)",
        "operator": "Pemex Logística / PMI Comercio Internacional",
        "city": "Coatzacoalcos / Salina Cruz",
        "state": "Veracruz / Oaxaca",
        "country": "Mexico",
        "capacity_bpd": 650000,
        "lat": 18.1400,
        "lon": -94.4150,
        "fob_diff_usd_bbl": 0.15,
        "modes": ["ocean_tanker", "pipeline", "truck"],
    },
    "PORT_COVENAS_COL": {
        "id": "PORT_COVENAS_COL",
        "name": "Coveñas Marine Terminal & Llanos Basin Wellheads (Colombia)",
        "facility_type": "Marine Terminal & Ocensa Pipeline (EXW/FOB/FCA)",
        "operator": "Ecopetrol S.A., Cenit Transporte, Frontera Energy, GeoPark",
        "city": "Coveñas / Cartagena",
        "state": "Sucre / Bolívar",
        "country": "Colombia",
        "capacity_bpd": 620000,
        "lat": 9.4056,
        "lon": -75.6881,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline", "truck"],
    },
    "PORT_BALAO_ECUADOR": {
        "id": "PORT_BALAO_ECUADOR",
        "name": "Balao Marine Terminal & Oriente Basin SOTE/OCP Wellheads (EC)",
        "facility_type": "Marine Terminal & Pipeline (EXW/FOB/FCA)",
        "operator": "EP Petroecuador, OCP Ecuador, Andes Petroleum",
        "city": "Esmeraldas",
        "state": "Esmeraldas",
        "country": "Ecuador",
        "capacity_bpd": 480000,
        "lat": 0.9881,
        "lon": -79.6542,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline"],
    },
    "PORT_SANTOS_PRESAL_BR": {
        "id": "PORT_SANTOS_PRESAL_BR",
        "name": "Port of Santos / TEBIG Angra & Pre-Salt FPSOs (Brazil)",
        "facility_type": "Offshore FPSO Wellhead & Marine Terminal (EXW/FOB)",
        "operator": "Petrobras, Shell Brasil, TotalEnergies, Galp, CNOOC",
        "city": "Santos / Angra dos Reis",
        "state": "São Paulo / Rio",
        "country": "Brazil",
        "capacity_bpd": 3100000,
        "lat": -23.9608,
        "lon": -46.3336,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "truck"],
    },
    "PORT_ROSALES_VACA_MUERTA_AR": {
        "id": "PORT_ROSALES_VACA_MUERTA_AR",
        "name": "Port Rosales (Bahía Blanca) & Vaca Muerta Basin (Argentina)",
        "facility_type": "Unconventional Wellhead & Marine Port (EXW/FOB)",
        "operator": "YPF S.A., Oiltanking Ebytem, Vista Energy, PAE",
        "city": "Bahía Blanca / Comodoro Rivadavia",
        "state": "Buenos Aires / Chubut",
        "country": "Argentina",
        "capacity_bpd": 680000,
        "lat": -38.7183,
        "lon": -62.2663,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline", "truck"],
    },
    "SHELL_PERNIS_ROTTERDAM": {
        "id": "SHELL_PERNIS_ROTTERDAM",
        "name": "Port of Rotterdam (ARA Hub) & Shell Pernis Mega-Refinery (NL)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/CIF/Rack)",
        "operator": "Shell Nederland, ExxonMobil Rotterdam, TotalEnergies Antwerp, Vitol",
        "city": "Rotterdam",
        "state": "South Holland",
        "country": "Netherlands",
        "capacity_bpd": 1400000,
        "lat": 51.8897,
        "lon": 4.3856,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "pipeline", "truck"],
    },
    "PORT_NORTH_SEA_SULLOM": {
        "id": "PORT_NORTH_SEA_SULLOM",
        "name": "North Sea Terminals: Sullom Voe / Hound Point (UK) & Mongstad (NO)",
        "facility_type": "Offshore Wellheads & Marine Terminal (EXW/FOB)",
        "operator": "Equinor, Shell, BP, TotalEnergies, INEOS FPS",
        "city": "Sullom Voe / Bergen",
        "state": "Scotland / Norway",
        "country": "UK / Norway",
        "capacity_bpd": 2100000,
        "lat": 60.4539,
        "lon": -1.2858,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline"],
    },
    "PORT_AUGUSTA_MED": {
        "id": "PORT_AUGUSTA_MED",
        "name": "Port of Augusta / Priolo (Sicily) & Sarroch Hub (Italy)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/CIF/Rack)",
        "operator": "GOI Energy (ISAB), Saras SpA, Sonatrach, Eni Trading",
        "city": "Augusta / Siracusa",
        "state": "Sicilia",
        "country": "Italy",
        "capacity_bpd": 650000,
        "lat": 37.2319,
        "lon": 15.2211,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "truck"],
    },
    "PORT_NOVOROSSIYSK_CPC": {
        "id": "PORT_NOVOROSSIYSK_CPC",
        "name": "Port of Novorossiysk / CPC Black Sea Terminal & Primorsk",
        "facility_type": "Marine Port & Pipeline Head (FOB/FCA)",
        "operator": "CPC Consortium (Tengizchevroil), Transneft, Lukoil, KazMunayGas",
        "city": "Novorossiysk",
        "state": "Krasnodar",
        "country": "Russia / Kazakhstan",
        "capacity_bpd": 2400000,
        "lat": 44.7239,
        "lon": 37.7686,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline"],
    },
    "PORT_FUJAIRAH_RAS_TANURA": {
        "id": "PORT_FUJAIRAH_RAS_TANURA",
        "name": "Port of Fujairah (UAE) & Ras Tanura Terminal (Persian Gulf)",
        "facility_type": "Marine Port & Persian Gulf Wellhead (EXW/FOB)",
        "operator": "Saudi Aramco, ADNOC, SOMO, KPC, QatarEnergy",
        "city": "Fujairah / Ras Tanura",
        "state": "UAE / Saudi Arabia",
        "country": "UAE / Saudi Arabia",
        "capacity_bpd": 8500000,
        "lat": 25.1288,
        "lon": 56.3265,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "pipeline"],
    },
    "PORT_SINGAPORE_JURONG": {
        "id": "PORT_SINGAPORE_JURONG",
        "name": "Port of Singapore / Jurong Island (Asia-Pacific Hub)",
        "facility_type": "Marine Port & Mega-Refinery (FOB/CIF/Rack)",
        "operator": "ExxonMobil Jurong, Aster (Shell/Chandra Asri), PetroChina, Vitol Asia",
        "city": "Jurong Island",
        "state": "Singapore",
        "country": "Singapore",
        "capacity_bpd": 1300000,
        "lat": 1.2644,
        "lon": 103.7042,
        "fob_diff_usd_bbl": 0.00,
        "modes": ["ocean_tanker", "marine_barge", "truck"],
    },
}

_ALL_INCOTERM_ORDER = ["FOB", "EXW", "FCA", "CIF", "CFR", "FAS", "DAP", "DDP", "RACK", "CPT", "CIP"]

_REGION_BY_MASTER_ID: dict[str, str] = {
    "WELL_PERMIAN_MIDLAND": "US_CONT",
    "WELL_EAGLE_FORD_STX": "US_CONT",
    "WELL_BAKKEN_WILLISTON": "US_CONT",
    "WELL_MISSISSIPPI_NATCHEZ": "US_CONT",
    "WELL_SJV_MIDWAY_SUNSET": "US_WEST",
    "WELL_ROCKIES_GUERNSEY": "US_CONT",
    "HUB_CUSHING_OK": "US_CONT",
    "COLONIAL_COLLINS": "US_CONT",
    "HUB_MONT_BELVIEU_TX": "US_CONT",
    "HUB_HENRY_HUB_LA": "US_CONT",
    "HUB_ST_JAMES_LOOP": "US_CONT",
    "PORT_HOUSTON_MEH": "US_CONT",
    "VALERO_CORPUS_CHRISTI": "US_CONT",
    "DEER_PARK_PEMEX": "US_CONT",
    "CHEVRON_PASCAGOULA": "US_CONT",
    "MARATHON_GARYVILLE": "US_CONT",
    "EXXON_BATON_ROUGE": "US_CONT",
    "ERGON_VICKSBURG": "US_CONT",
    "HUNT_TUSCALOOSA": "US_CONT",
    "PORT_EVERGLADES_FL": "US_EAST",
    "PORT_NYH_LINDEN": "US_EAST",
    "PORT_LA_LONG_BEACH": "US_WEST",
    "HUB_CHICAGO_WHITING": "US_CONT",
    "HUB_HARDISTY_ALBERTA": "CANADA",
    "HUB_EDMONTON_TMX": "CANADA",
    "PORT_VANCOUVER_WESTRIDGE": "CANADA",
    "PORT_PUERTO_JOSE_VE": "VENEZUELA",
    "PORT_AMUAY_CARDON_VE": "VENEZUELA",
    "DOS_BOCAS_OLMECA": "MEXICO",
    "PORT_PAJARITOS_SALINA_MX": "MEXICO",
    "PORT_COVENAS_COL": "COLOMBIA",
    "PORT_BALAO_ECUADOR": "ECUADOR",
    "PORT_SANTOS_PRESAL_BR": "BRAZIL",
    "PORT_ROSALES_VACA_MUERTA_AR": "ARGENTINA",
    "SHELL_PERNIS_ROTTERDAM": "EUROPE_NWE",
    "PORT_NORTH_SEA_SULLOM": "EUROPE_NWE",
    "PORT_AUGUSTA_MED": "EUROPE_MED",
    "PORT_NOVOROSSIYSK_CPC": "BLACK_SEA",
    "PORT_FUJAIRAH_RAS_TANURA": "MIDEAST",
    "PORT_SINGAPORE_JURONG": "ASIA",
}


def normalize_state_label(raw_state: Optional[str]) -> str:
    """Normalize producing state/region names cleanly matching ArgusFK_2 conventions."""
    s = str(raw_state or "").strip()
    if not s:
        return "Texas"
    if re.search(r"\btexas\b|\btx\b", s, re.I):
        return "Texas"
    if re.search(r"\blouisiana\b", s, re.I):
        return "Louisiana"
    if re.search(r"\boklahoma\b", s, re.I):
        return "Oklahoma"
    if re.search(r"\bmississippi\b", s, re.I):
        return "Mississippi"
    if re.search(r"\balabama\b", s, re.I):
        return "Alabama"
    if re.search(r"\bflorida\b", s, re.I):
        return "Florida"
    if re.search(r"\bcalifornia\b", s, re.I):
        return "California"
    if re.search(r"wyoming|colorado|rockies", s, re.I):
        return "Wyoming / Rockies"
    if re.search(r"north dakota|minnesota", s, re.I):
        return "North Dakota"
    if re.search(r"new jersey|new york|nyh", s, re.I):
        return "New Jersey / NYH"
    if re.search(r"\billinois\b|\bindiana\b", s, re.I):
        return "Illinois"
    if re.search(r"holanda|south holland|netherlands", s, re.I):
        return "South Holland"
    if re.search(r"scotland|norway|vestland", s, re.I):
        return "Scotland / Norway"
    if re.search(r"golfo|uae|fujairah|saudi", s, re.I):
        return "UAE / Saudi Arabia"
    return s


def compute_supported_incoterms(facility: dict[str, Any]) -> list[str]:
    """Compute exact Incoterms 2020 rules supported by a facility based on type + modes."""
    ftype = str(facility.get("facility_type") or "").upper()
    fname = str(facility.get("name") or "").upper()
    combined = f"{ftype} {fname}"
    modes = {str(m).lower() for m in (facility.get("modes") or [])}

    supported: set[str] = set()

    # Check explicit parenthetical/code tags + physical facility roles
    has_well = any(k in combined for k in ("WELLHEAD", "PRODUCING BASIN", "POZO", "CUENCA", "EXW", "FPSO"))
    has_pipe = any(k in combined for k in ("PIPELINE", "OLEODUCTO", "INJECTION", "FCA", "CAVERN", "HEADER"))
    has_marine = any(
        k in combined
        for k in ("MARINE", "PORT", "PUERTO", "FOB", "VLCC", "LNG", "BERTH", "MUELLE", "DEEPWATER")
    )
    has_refinery = any(k in combined for k in ("REFINERY", "REFINER", "RACK", "WHOLESALE"))

    if has_well:
        supported.update({"EXW", "FCA"})
    if has_pipe or "pipeline" in modes:
        supported.update({"FCA", "CPT", "CIP"})
    if has_marine or ("ocean_tanker" in modes or "marine_barge" in modes):
        if has_marine:
            supported.update({"FOB", "FAS", "CFR", "CIF"})
        elif "marine_barge" in modes and (has_refinery or has_well):
            supported.update({"FOB", "FAS"})
    if has_refinery or "truck" in modes:
        if has_refinery or "RACK" in ftype:
            supported.update({"RACK", "DAP", "DDP", "CPT", "CIP"})
        else:
            supported.update({"DAP", "DDP"})

    if not supported:
        supported.update({"FOB", "FCA"})

    return [code for code in _ALL_INCOTERM_ORDER if code in supported]


def _detect_asset_location_and_keys(asset: dict[str, Any]) -> tuple[str, str, str, float, float, list[str]]:
    """
    Accurately determine (region_tag, real_state, real_country, lat, lon, master_keys)
    from live asset metadata using word-boundary regexes (fixing ArgusFK_2 substring bugs).
    """
    sym = str(asset.get("symbol") or "").upper()
    name = str(asset.get("name") or "").upper()
    hub = str(asset.get("basin_hub") or "").upper()
    country = str(asset.get("country") or "").strip()
    country_up = country.upper()
    text = f"{sym} {name} {hub} {country_up}"

    # 1. Canada
    if any(k in text for k in ("CANADA", "ALBERTA", "HARDISTY", "EDMONTON", "ATHABASCA", "SASKATCHEWAN", "BRITISH COLUMBIA", "COLD LAKE", "WCS", "SYNCRUDE")) or re.search(r"-(?:ALB|SASK|CAN|EDM|BCL)\b", sym):
        if "VANCOUVER" in text or "BRITISH COLUMBIA" in text or "-BCL" in sym:
            return ("CANADA", "British Columbia", "Canada", 49.2889, -122.9519, ["HUB_EDMONTON_TMX", "PORT_VANCOUVER_WESTRIDGE", "HUB_HARDISTY_ALBERTA"])
        return ("CANADA", "Alberta", "Canada", 52.6567, -111.2989, ["HUB_HARDISTY_ALBERTA", "HUB_EDMONTON_TMX", "PORT_VANCOUVER_WESTRIDGE"])

    # 2. Venezuela
    if any(k in text for k in ("VENEZUELA", "MEREY", "ORINOCO", "JOSE", "AMUAY", "BOSCAN", "BOSCÁN", "HAMACA")):
        return ("VENEZUELA", "Anzoátegui", "Venezuela", 10.0833, -64.8333, ["PORT_PUERTO_JOSE_VE", "PORT_AMUAY_CARDON_VE"])

    # 3. Mexico
    if any(k in text for k in ("MEXICO", "MÉXICO", "MAYA", "ISTHMUS", "ISTMO", "OLMECA", "DOS BOCAS", "PAJARITOS", "SALINA CRUZ")):
        return ("MEXICO", "Tabasco", "Mexico", 18.4239, -93.2081, ["DOS_BOCAS_OLMECA", "PORT_PAJARITOS_SALINA_MX", "DEER_PARK_PEMEX"])

    # 4. Colombia
    if any(k in text for k in ("COLOMBIA", "CASTILLA", "VASCONIA", "COVENAS", "COVEÑAS", "LLANOS", "CUSIANA")):
        return ("COLOMBIA", "Sucre / Bolívar", "Colombia", 9.4056, -75.6881, ["PORT_COVENAS_COL"])

    # 5. Ecuador
    if any(k in text for k in ("ECUADOR", "ORIENTE", "NAPO", "BALAO", "ESMERALDAS")):
        return ("ECUADOR", "Esmeraldas", "Ecuador", 0.9881, -79.6542, ["PORT_BALAO_ECUADOR"])

    # 6. Brazil
    if any(k in text for k in ("BRAZIL", "BRASIL", "SANTOS", "TUPI", "LULA", "BUZIOS", "BÚZIOS", "PRE-SALT")):
        return ("BRAZIL", "São Paulo / Rio", "Brazil", -23.9608, -46.3336, ["PORT_SANTOS_PRESAL_BR"])

    # 7. Argentina
    if any(k in text for k in ("ARGENTINA", "MEDANITO", "ESCALANTE", "VACA MUERTA", "ROSALES")):
        return ("ARGENTINA", "Buenos Aires / Chubut", "Argentina", -38.7183, -62.2663, ["PORT_ROSALES_VACA_MUERTA_AR"])

    # 8. North Sea / Europe
    if any(k in text for k in ("BRENT", "NORTH SEA", "SULLOM", "FORTIES", "OSEBERG", "EKOFISK", "TROLL", "JOHAN SVERDRUP", "UNITED KINGDOM", "NORWAY")):
        return ("EUROPE_NWE", "Scotland / Norway", "UK / Norway", 60.4539, -1.2858, ["PORT_NORTH_SEA_SULLOM", "SHELL_PERNIS_ROTTERDAM"])

    if any(k in text for k in ("NETHERLANDS", "ROTTERDAM", "TITLE TRANSFER", "TTF", "ARA", "NWE")):
        return ("EUROPE_NWE", "South Holland", "Netherlands", 51.8897, 4.3856, ["SHELL_PERNIS_ROTTERDAM", "PORT_NORTH_SEA_SULLOM"])

    if any(k in text for k in ("URALS", "CPC", "NOVOROSSIYSK", "BLACK SEA", "TENGIZ", "KAZAKHSTAN")):
        return ("BLACK_SEA", "Krasnodar", "Russia / Kazakhstan", 44.7239, 37.7686, ["PORT_NOVOROSSIYSK_CPC", "PORT_AUGUSTA_MED"])

    if re.search(r"\b(MEDITERRANEAN|AUGUSTA|ITALY|SARROCH|SAHARAN|ES SIDER|BTC|CEYHAN|MED)\b", text):
        return ("EUROPE_MED", "Sicilia", "Italy", 37.2319, 15.2211, ["PORT_AUGUSTA_MED", "SHELL_PERNIS_ROTTERDAM"])

    # 9. Middle East & Africa Exports
    if any(k in text for k in ("DUBAI", "OMAN", "FUJAIRAH", "ARAB", "RAS TANURA", "BASRAH", "MURBAN", "DAS", "QATAR", "KUWAIT", "SAUDI", "UAE")):
        return ("MIDEAST", "UAE / Saudi Arabia", "UAE / Saudi Arabia", 25.1288, 56.3265, ["PORT_FUJAIRAH_RAS_TANURA", "PORT_SINGAPORE_JURONG"])

    if any(k in text for k in ("BONNY", "FORCADOS", "QUA IBOE", "ESCRVOS", "NIGERIA", "CABINDA", "DALIA", "GIRASSOL", "ANGOLA", "DJENO")):
        return ("EUROPE_NWE", "Scotland / Norway", country or "West Africa", 6.0, 4.0, ["SHELL_PERNIS_ROTTERDAM", "PORT_AUGUSTA_MED"])

    # 10. Asia-Pacific
    if any(k in text for k in ("SINGAPORE", "JURONG", "MOPS", "ASIA", "TOKYO", "INCHEON", "ESPO", "TAPIS", "DAELIM", "CHINA", "JAPAN", "KOREA", "MALAYSIA")):
        return ("ASIA", "Singapore", country or "Asia-Pacific", 1.2644, 103.7042, ["PORT_SINGAPORE_JURONG", "PORT_FUJAIRAH_RAS_TANURA"])

    # 11. Natural Gas & NGLs (US Hubs)
    if sym.startswith("FT-NG-HH") or "HENRY HUB" in text or "ERATH" in text:
        return (
            "US_CONT",
            "Louisiana",
            "United States",
            29.9558,
            -92.0379,
            ["HUB_HENRY_HUB_LA", "HUB_ST_JAMES_LOOP", "COLONIAL_COLLINS", "PORT_HOUSTON_MEH", "HUB_CUSHING_OK"],
        )
    if sym.startswith("FT-NGL-") or "MONT BELVIEU" in text or any(k in text for k in ("PROPANE", "BUTANE", "ETHANE", "NATURAL GASOLINE")):
        return (
            "US_CONT",
            "Texas",
            "United States",
            29.8458,
            -94.8908,
            ["HUB_MONT_BELVIEU_TX", "PORT_HOUSTON_MEH", "VALERO_CORPUS_CHRISTI", "HUB_ST_JAMES_LOOP", "COLONIAL_COLLINS"],
        )

    # 12. US Specific Crudes (Oklahoma / Cushing, Texas Permian, Eagle Ford, Louisiana, Bakken, Rockies, California)
    if "CUSHING" in text or "OKLAHOMA" in text or "SCOOP" in text or "STACK" in text or "-CUSH" in sym:
        return (
            "US_CONT",
            "Oklahoma",
            "United States",
            35.9798,
            -96.7678,
            [
                "HUB_CUSHING_OK",
                "WELL_PERMIAN_MIDLAND",
                "WELL_EAGLE_FORD_STX",
                "PORT_HOUSTON_MEH",
                "VALERO_CORPUS_CHRISTI",
                "DEER_PARK_PEMEX",
                "HUB_ST_JAMES_LOOP",
                "MARATHON_GARYVILLE",
                "CHEVRON_PASCAGOULA",
            ],
        )
    if any(k in text for k in ("MIDLAND", "PERMIAN", "WTS", "DELAWARE BASIN")):
        return (
            "US_CONT",
            "Texas",
            "United States",
            31.9973,
            -102.0779,
            ["WELL_PERMIAN_MIDLAND", "PORT_HOUSTON_MEH", "VALERO_CORPUS_CHRISTI", "DEER_PARK_PEMEX", "HUB_CUSHING_OK"],
        )
    if any(k in text for k in ("EAGLE FORD", "CORPUS CHRISTI", "INGLESIDE")):
        return (
            "US_CONT",
            "Texas",
            "United States",
            27.8175,
            -97.4336,
            ["WELL_EAGLE_FORD_STX", "VALERO_CORPUS_CHRISTI", "PORT_HOUSTON_MEH"],
        )
    if any(k in text for k in ("BAKKEN", "WILLISTON", "CLEARBROOK", "CHICAGO", "WHITING", "PATOKA", "MIDWEST")):
        return (
            "US_CONT",
            "North Dakota",
            "United States",
            47.6952,
            -95.4305,
            ["WELL_BAKKEN_WILLISTON", "HUB_CHICAGO_WHITING", "HUB_CUSHING_OK", "HUB_ST_JAMES_LOOP"],
        )
    if any(k in text for k in ("GUERNSEY", "NIOBRARA", "WYOMING", "ROCKIES", "UINTAH", "UTAH", "COLORADO")):
        return (
            "US_CONT",
            "Wyoming / Rockies",
            "United States",
            42.2697,
            -104.7416,
            ["WELL_ROCKIES_GUERNSEY", "HUB_CUSHING_OK", "HUB_CHICAGO_WHITING"],
        )
    if any(k in text for k in ("ALASKA", "ANS", "SAN JOAQUIN", "MIDWAY", "CALIFORNIA", "LONG BEACH", "KERN", "USWC")):
        return (
            "US_WEST",
            "California",
            "United States",
            33.7542,
            -118.2165,
            ["WELL_SJV_MIDWAY_SUNSET", "PORT_LA_LONG_BEACH", "PORT_VANCOUVER_WESTRIDGE"],
        )
    if any(k in text for k in ("LLS", "HLS", "MARS", "POSEIDON", "ST. JAMES", "LOUISIANA", "GULF OF MEXICO", "THUNDER HORSE")):
        return (
            "US_CONT",
            "Louisiana",
            "United States",
            30.0074,
            -90.8732,
            ["HUB_ST_JAMES_LOOP", "MARATHON_GARYVILLE", "EXXON_BATON_ROUGE", "PORT_HOUSTON_MEH", "CHEVRON_PASCAGOULA"],
        )
    if any(k in text for k in ("MISSISSIPPI", "PASCAGOULA", "VICKSBURG", "TUSCALOOSA")):
        return (
            "US_CONT",
            "Mississippi",
            "United States",
            31.5604,
            -91.4032,
            ["WELL_MISSISSIPPI_NATCHEZ", "CHEVRON_PASCAGOULA", "ERGON_VICKSBURG", "HUNT_TUSCALOOSA"],
        )
    if any(k in text for k in ("NYH", "NEW YORK", "LINDEN", "EAST COAST")):
        return (
            "US_EAST",
            "New Jersey / NYH",
            "United States",
            40.6220,
            -74.2446,
            ["PORT_NYH_LINDEN", "COLONIAL_COLLINS", "PORT_EVERGLADES_FL"],
        )

    # Default US Gulf Coast / Continental Crudes
    return (
        "US_CONT",
        "Texas",
        country or "United States",
        29.7424,
        -95.2789,
        [
            "WELL_PERMIAN_MIDLAND",
            "WELL_EAGLE_FORD_STX",
            "HUB_CUSHING_OK",
            "PORT_HOUSTON_MEH",
            "VALERO_CORPUS_CHRISTI",
            "HUB_ST_JAMES_LOOP",
            "MARATHON_GARYVILLE",
            "CHEVRON_PASCAGOULA",
        ],
    )


def _compatible_regions_for(region_tag: str) -> set[str]:
    if region_tag == "US_CONT":
        return {"US_CONT", "US_EAST"}
    if region_tag == "US_WEST":
        return {"US_WEST", "CANADA"}
    if region_tag == "CANADA":
        return {"CANADA", "US_CONT"}
    if region_tag == "EUROPE_NWE":
        return {"EUROPE_NWE", "EUROPE_MED"}
    return {region_tag}


def resolve_normalized_origins(
    asset: dict[str, Any],
    upstream_origins: Optional[list[dict[str, Any]]] = None,
    incoterm: Optional[str] = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """
    Merge and normalize FuelTrack origins with the full ArgusFK_2 master catalog,
    fixing misattributed states, discarding foreign leaks, attaching `supported_incoterms[]`,
    and filtering strictly when `incoterm` is provided.
    """
    region_tag, real_state, real_country, default_lat, default_lon, master_keys = _detect_asset_location_and_keys(asset)
    allowed_regions = _compatible_regions_for(region_tag)
    hub_name = str(asset.get("basin_hub") or asset.get("name") or asset.get("symbol") or "").strip()

    seen_ids: set[str] = set()
    normalized: list[dict[str, Any]] = []

    def _push(raw_node: dict[str, Any]) -> None:
        nid = str(raw_node.get("id") or "").strip()
        if not nid or nid in seen_ids:
            return
        seen_ids.add(nid)
        node = dict(raw_node)
        node["state"] = normalize_state_label(node.get("state"))
        node["supported_incoterms"] = compute_supported_incoterms(node)
        normalized.append(node)

    # 1. Process valid upstream origins first (fixing PRODUCT_ORIGIN bugs & dropping foreign leaks)
    for raw in upstream_origins or []:
        nid = str(raw.get("id") or "").strip()
        if not nid:
            continue

        if nid == "PRODUCT_ORIGIN":
            fixed = dict(raw)
            fixed["name"] = f"{hub_name} ({real_country})" if real_country.lower() not in hub_name.lower() else hub_name
            fixed["state"] = real_state
            fixed["country"] = real_country
            fixed["lat"] = float(fixed.get("lat") or default_lat)
            fixed["lon"] = float(fixed.get("lon") or default_lon)
            # Determine realistic primary role (gas/pipeline hub vs wellhead vs port)
            if real_country in ("United States", "Canada") and region_tag in ("US_CONT", "CANADA"):
                if "WELL" in str(master_keys[0]):
                    fixed["facility_type"] = "Wellhead / Producing Basin (EXW/FCA)"
                    fixed["modes"] = ["pipeline", "truck"]
                elif "HUB" in str(master_keys[0]):
                    fixed["facility_type"] = "Pipeline Hub & Storage Terminal (FCA)"
                    fixed["modes"] = ["pipeline", "truck"]
                else:
                    fixed["facility_type"] = "Marine & Pipeline Terminal (FOB/FCA)"
                    fixed["modes"] = ["pipeline", "marine_barge", "ocean_tanker", "truck"]
            else:
                fixed["facility_type"] = "Primary Export Terminal / Hub (FOB/CIF)"
                fixed["modes"] = ["ocean_tanker", "pipeline"]
            fixed["is_primary_product_origin"] = True
            _push(fixed)
            continue

        # Check if upstream node ID belongs to an incompatible foreign region
        master_region = _REGION_BY_MASTER_ID.get(nid)
        if master_region and master_region not in allowed_regions:
            continue

        # Prefer canonical cleaned coordinates/metadata when node is in MASTER_WELLS_PORTS_REFINERIES
        if nid in MASTER_WELLS_PORTS_REFINERIES:
            _push(MASTER_WELLS_PORTS_REFINERIES[nid])
        else:
            _push(raw)

    # 2. Enrich with curated ArgusFK_2 region-specific wells, pipelines, refineries & ports
    for key in master_keys:
        if key in MASTER_WELLS_PORTS_REFINERIES:
            _push(MASTER_WELLS_PORTS_REFINERIES[key])

    # Build full Incoterm availability summary across all normalized facilities
    incoterm_summary: dict[str, int] = {code: 0 for code in _ALL_INCOTERM_ORDER}
    for fac in normalized:
        for code in fac.get("supported_incoterms") or []:
            if code in incoterm_summary:
                incoterm_summary[code] += 1

    # 3. Apply strict Incoterm filter if requested
    if incoterm:
        req = incoterm.strip().upper()
        filtered = [fac for fac in normalized if req in (fac.get("supported_incoterms") or [])]
        return filtered, incoterm_summary

    return normalized, incoterm_summary
