# -*- coding: utf-8 -*-
{
    "name": "HSO Trading Header & Floating Action Bridge",
    "version": "19.0.1.0.0",
    "category": "Website",
    "summary": "Integrates smart Login/Dashboard button, responsive phone link, and WhatsApp/Phone floating buttons into hsotrading.com without altering pre-login pages (Odoo 19).",
    "author": "HSO Trading",
    "website": "https://www.hsotrading.com",
    "license": "LGPL-3",
    "depends": ["website"],
    "data": [
        "views/header_bridge_templates.xml",
    ],
    "assets": {
        "web.assets_frontend": [
            "hso_trading_header_bridge/static/src/css/hso_header_bridge.css",
            "hso_trading_header_bridge/static/src/js/hso_auth_header_sync.js",
        ],
    },
    "installable": True,
    "application": False,
}
