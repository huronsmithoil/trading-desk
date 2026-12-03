# -*- coding: utf-8 -*-
{
    "name": "HSO Trading — FuelTrack Quoting Engine",
    "version": "19.0.1.0.0",
    "category": "Sales/Trading",
    "summary": "Motor institucional de cotizaciones FuelTrack Pro (Mercado Físico Oil & Gas vs Mercado Digital/Papers) con referencia SOX 404 Bid/Ask y trazabilidad SHA-256.",
    "author": "HSO Trading",
    "website": "https://www.hsotrading.com",
    "license": "LGPL-3",
    "depends": ["base", "mail"],
    "data": [
        "security/hso_fueltrack_security.xml",
        "security/ir.model.access.csv",
        "data/ir_sequence_data.xml",
        "data/ir_config_parameter.xml",
        "views/hso_fueltrack_quote_views.xml",
    ],
    "installable": True,
    "application": True,
}
