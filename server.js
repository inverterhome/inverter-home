const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();

const PORT = 3000;

// ==============================
// DATABASE
// ==============================

const db = new Database(
    path.join(__dirname, "database", "bookings.db")
);

db.pragma("journal_mode = WAL");


// ==============================
// CREATE TABLE
// ==============================

db.exec(`
    CREATE TABLE IF NOT EXISTS bookings (

        id INTEGER PRIMARY KEY AUTOINCREMENT,

        service TEXT NOT NULL,

        name TEXT NOT NULL,

        mobile TEXT NOT NULL,

        brand TEXT NOT NULL,

        model TEXT NOT NULL,

        address TEXT NOT NULL,

        booking_date TEXT NOT NULL,

        created_at TEXT DEFAULT CURRENT_TIMESTAMP

    )
`);


// ==============================
// SERVICE LIMITS
// ==============================

const SERVICE_LIMITS = {

    "Washing Machine Repair": 3,

    "Refrigerator Repair": 2,

    "Hot Water Service": 1

};

const TOTAL_DAILY_LIMIT = 6;


// ==============================
// MIDDLEWARE
// ==============================

app.use(express.json());

app.use(express.static(
    path.join(__dirname, "public")
));


// ==============================
// GET AVAILABLE SLOTS
// ==============================

app.get("/api/availability", (req, res) => {

    const date = req.query.date;

    if (!date) {

        return res.status(400).json({
            success: false,
            message: "Date is required"
        });

    }


    const rows = db.prepare(`
        SELECT service, COUNT(*) AS count
        FROM bookings
        WHERE booking_date = ?
        GROUP BY service
    `).all(date);


    const counts = {

        "Washing Machine Repair": 0,

        "Refrigerator Repair": 0,

        "Hot Water Service": 0

    };


    rows.forEach(row => {

        counts[row.service] = row.count;

    });


    const total =
        counts["Washing Machine Repair"] +
        counts["Refrigerator Repair"] +
        counts["Hot Water Service"];


    res.json({

        success: true,

        date: date,

        total: {

            used: total,

            limit: TOTAL_DAILY_LIMIT,

            remaining: Math.max(
                TOTAL_DAILY_LIMIT - total,
                0
            )

        },

        services: {

            "Washing Machine Repair": {

                used:
                    counts["Washing Machine Repair"],

                limit:
                    SERVICE_LIMITS["Washing Machine Repair"],

                remaining:
                    Math.max(
                        SERVICE_LIMITS["Washing Machine Repair"] -
                        counts["Washing Machine Repair"],
                        0
                    )

            },


            "Refrigerator Repair": {

                used:
                    counts["Refrigerator Repair"],

                limit:
                    SERVICE_LIMITS["Refrigerator Repair"],

                remaining:
                    Math.max(
                        SERVICE_LIMITS["Refrigerator Repair"] -
                        counts["Refrigerator Repair"],
                        0
                    )

            },


            "Hot Water Service": {

                used:
                    counts["Hot Water Service"],

                limit:
                    SERVICE_LIMITS["Hot Water Service"],

                remaining:
                    Math.max(
                        SERVICE_LIMITS["Hot Water Service"] -
                        counts["Hot Water Service"],
                        0
                    )

            }

        }

    });

});


// ==============================
// CREATE BOOKING
// ==============================

app.post("/api/bookings", (req, res) => {

    const {

        service,

        name,

        mobile,

        brand,

        model,

        address,

        date

    } = req.body;


    // ==========================
    // VALIDATION
    // ==========================

    if (

        !service ||
        !name ||
        !mobile ||
        !brand ||
        !model ||
        !address ||
        !date

    ) {

        return res.status(400).json({

            success: false,

            message:
                "Please fill all required fields."

        });

    }


    // ==========================
    // CHECK SERVICE
    // ==========================

    if (!SERVICE_LIMITS[service]) {

        return res.status(400).json({

            success: false,

            message:
                "Invalid service."

        });

    }


    // ==========================
    // GET CURRENT COUNT
    // ==========================

    const serviceRow = db.prepare(`
        SELECT COUNT(*) AS count
        FROM bookings
        WHERE service = ?
        AND booking_date = ?
    `).get(service, date);


    const totalRow = db.prepare(`
        SELECT COUNT(*) AS count
        FROM bookings
        WHERE booking_date = ?
    `).get(date);


    const serviceCount =
        serviceRow.count;

    const totalCount =
        totalRow.count;


    // ==========================
    // SERVICE LIMIT
    // ==========================

    if (

        serviceCount >=
        SERVICE_LIMITS[service]

    ) {

        return res.status(409).json({

            success: false,

            type: "SERVICE_LIMIT",

            message:
                `${service} booking limit is full for ${date}.`

        });

    }


    // ==========================
    // TOTAL LIMIT
    // ==========================

    if (
        totalCount >=
        TOTAL_DAILY_LIMIT
    ) {

        return res.status(409).json({

            success: false,

            type: "TOTAL_LIMIT",

            message:
                `Daily booking limit of ${TOTAL_DAILY_LIMIT} is full for ${date}.`

        });

    }


    // ==========================
    // INSERT BOOKING
    // ==========================

    const insert = db.prepare(`
        INSERT INTO bookings
        (
            service,
            name,
            mobile,
            brand,
            model,
            address,
            booking_date
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);


    const result = insert.run(

        service,

        name.trim(),

        mobile.trim(),

        brand.trim(),

        model.trim(),

        address.trim(),

        date

    );


    // ==========================
    // SUCCESS
    // ==========================

    res.status(201).json({

        success: true,

        message:
            "Booking confirmed successfully.",

        bookingId:
            result.lastInsertRowid

    });

});


// ==============================
// ADMIN LOGIN
// ==============================

app.post("/api/admin/login", (req, res) => {

    const { password } = req.body;

    if (password === "970728") {

        return res.json({
            success: true,
            message: "Admin login successful"
        });

    }

    res.status(401).json({
        success: false,
        message: "Wrong password"
    });

});


// ==============================
// ADMIN - VIEW BOOKINGS
// ==============================

app.get("/api/admin/bookings", (req, res) => {

    const bookings = db.prepare(`
        SELECT *
        FROM bookings
        ORDER BY booking_date ASC, id ASC
    `).all();

    res.json({
        success: true,
        bookings: bookings
    });

});

// ==============================
// DELETE BOOKING
// ==============================

app.delete(
    "/api/admin/bookings/:id",
    (req, res) => {

        const id =
            Number(req.params.id);


        if (!id) {

            return res.status(400).json({

                success: false,

                message:
                    "Invalid booking ID."

            });

        }


        const result = db.prepare(`
            DELETE FROM bookings
            WHERE id = ?
        `).run(id);


        if (result.changes === 0) {

            return res.status(404).json({

                success: false,

                message:
                    "Booking not found."

            });

        }


        res.json({

            success: true,

            message:
                "Booking deleted."

        });

    }
);


// ==============================
// START SERVER
// ==============================

app.listen(PORT, () => {

    console.log(
        `Inverter Home running at http://localhost:${PORT}`
    );

});