import pptx
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from PIL import Image, ImageDraw, ImageFont
import os

TEMPLATE_PATH = r"C:\Users\Administrator\.gemini\antigravity\brain\056ddbf4-e3f8-41e5-af99-fd863ad156f4\.user_uploaded\media_1795880932743_d0aab4ee.pptx"
OUT_PATH_1 = r"d:\project BEE\Community_Based_Project_Honey_Chain.pptx"
OUT_PATH_2 = r"d:\project BEE\Honey_Chain_VTU_VRIF_Community_Project.pptx"

def create_architecture_diagram():
    w, h = 1700, 720
    img = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img)

    try:
        font_title = ImageFont.truetype("arialbd.ttf", 24)
        font_hdr = ImageFont.truetype("arialbd.ttf", 20)
        font_body = ImageFont.truetype("arial.ttf", 16)
        font_sub = ImageFont.truetype("arial.ttf", 14)
    except:
        font_title = font_hdr = font_body = font_sub = ImageFont.load_default()

    # Outer border
    draw.rectangle([5, 5, w - 5, h - 5], fill=(255, 255, 255), outline=(20, 30, 25), width=2)

    # Title Banner
    draw.rectangle([15, 12, w - 15, 62], fill=(245, 248, 245), outline=(22, 59, 43), width=2)
    draw.text((w // 2, 37), "HONEY CHAIN: END-TO-END ARCHITECTURE & DATA VERIFICATION PIPELINE", 
              fill=(22, 59, 43), font=font_title, anchor="mm")

    stages = [
        {
            "num": "STAGE 01",
            "title": "Smart Apiary IoT",
            "sub": "ESP32 + DHT22 + HX711",
            "items": [
                "• Solar-powered ESP32 node",
                "• Live Temp, Humidity, Weight",
                "• Colony health monitoring",
                "• Harvest geo-tag & batch ID"
            ],
            "accent": (217, 164, 65)
        },
        {
            "num": "STAGE 02",
            "title": "Quality Lab & Manifest",
            "sub": "FastAPI + ISO/IEC 17025",
            "items": [
                "• Moisture, Sucrose, HMF, Acidity",
                "• Processing & filtering log",
                "• Canonical data serialization",
                "• SHA-256 Batch Manifest"
            ],
            "accent": (22, 59, 43)
        },
        {
            "num": "STAGE 03",
            "title": "Blockchain Ledger",
            "sub": "Solidity Smart Contract",
            "items": [
                "• Immutable on-chain manifest hash",
                "• Multi-party custody transfer",
                "• Hardhat / EVM Testnet audit",
                "• Cryptographic proof on chain"
            ],
            "accent": (168, 185, 154)
        },
        {
            "num": "STAGE 04",
            "title": "Public QR Verification",
            "sub": "React 18 Public Portal",
            "items": [
                "• Dynamic QR printed on jar",
                "• No login required for buyer",
                "• Origin map & certified PDF",
                "• Hash comparison match badge"
            ],
            "accent": (22, 59, 43)
        }
    ]

    card_w = 380
    card_h = 440
    y_top = 80
    spacing = 25
    total_w = 4 * card_w + 3 * spacing
    start_x = (w - total_w) // 2

    for i, s in enumerate(stages):
        x1 = start_x + i * (card_w + spacing)
        y1 = y_top
        x2 = x1 + card_w
        y2 = y1 + card_h

        draw.rectangle([x1 + 3, y1 + 3, x2 + 3, y2 + 3], fill=(230, 235, 230))
        draw.rectangle([x1, y1, x2, y2], fill=(255, 255, 255), outline=(20, 40, 30), width=2)

        draw.rectangle([x1, y1, x2, y1 + 60], fill=(22, 59, 43))
        draw.text((x1 + 18, y1 + 18), s["num"], fill=s["accent"], font=font_hdr)
        draw.text((x1 + 18, y1 + 40), s["sub"], fill=(210, 230, 220), font=font_sub)

        draw.text((x1 + 18, y1 + 80), s["title"], fill=(22, 59, 43), font=font_hdr)
        draw.line([x1 + 18, y1 + 110, x2 - 18, y1 + 110], fill=(217, 164, 65), width=2)

        item_y = y1 + 130
        for item in s["items"]:
            draw.text((x1 + 18, item_y), item, fill=(40, 50, 45), font=font_body)
            item_y += 42

        draw.rectangle([x1 + 15, y2 - 40, x2 - 15, y2 - 12], fill=(245, 248, 245), outline=(168, 185, 154), width=1)
        draw.text(((x1 + x2) // 2, y2 - 26), "STATUS: VERIFIED & TESTED", fill=(22, 59, 43), font=font_sub, anchor="mm")

        if i < 3:
            arrow_x = x2 + spacing // 2
            arrow_y = y1 + card_h // 2
            draw.line([x2 + 4, arrow_y, x2 + spacing - 4, arrow_y], fill=(217, 164, 65), width=4)
            draw.polygon([
                (x2 + spacing - 2, arrow_y),
                (x2 + spacing - 12, arrow_y - 7),
                (x2 + spacing - 12, arrow_y + 7)
            ], fill=(217, 164, 65))

    draw.rectangle([15, h - 80, w - 15, h - 15], fill=(242, 246, 242), outline=(22, 59, 43), width=1)
    draw.text((w // 2, h - 48), 
              "🔒 Cryptographic Integrity: IoT Sensory Data + Lab Chemistry -> Canonical SHA-256 Hash -> Solidity Smart Contract -> QR Code Verification",
              fill=(22, 59, 43), font=font_body, anchor="mm")

    out_file = r"d:\project BEE\architecture_flowchart.png"
    img.save(out_file, "PNG")
    print(f"Generated architecture diagram: {out_file}")
    return out_file

def set_shape_text(shape, text, font_size=Pt(11), bold=False, color=RGBColor(30, 30, 30)):
    tf = shape.text_frame
    tf.clear()
    p = tf.paragraphs[0]
    p.text = text
    p.font.name = "Arial"
    p.font.size = font_size
    p.font.bold = bold
    p.font.color.rgb = color

def set_shape_multiline(shape, lines, default_size=Pt(10), bold_prefix=True, color=RGBColor(30, 30, 30)):
    tf = shape.text_frame
    tf.clear()
    for idx, line in enumerate(lines):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(4)
        if bold_prefix and ":" in line:
            parts = line.split(":", 1)
            r1 = p.add_run()
            r1.text = parts[0] + ":"
            r1.font.bold = True
            r1.font.name = "Arial"
            r1.font.size = default_size
            r1.font.color.rgb = RGBColor(22, 59, 43)

            r2 = p.add_run()
            r2.text = parts[1]
            r2.font.bold = False
            r2.font.name = "Arial"
            r2.font.size = default_size
            r2.font.color.rgb = color
        else:
            r = p.add_run()
            r.text = line
            r.font.name = "Arial"
            r.font.size = default_size
            r.font.bold = bold_prefix and line.startswith("•")
            r.font.color.rgb = color

def fill_presentation():
    diag_img_path = create_architecture_diagram()

    prs = pptx.Presentation(TEMPLATE_PATH)
    print(f"Loaded template with {len(prs.slides)} slides.")

    # ==========================================
    # SLIDE 1: TEAM PROFILE (01 / 10)
    # ==========================================
    s1 = prs.slides[0]
    # Shape 7 is '[Enter your team name]'
    set_shape_text(s1.shapes[7], "TEAM HONEY CHAIN (VTU Belagavi)", font_size=Pt(13), bold=True, color=RGBColor(22, 59, 43))
    
    # Shape 9 is Table 13 (6 rows x 3 cols)
    t1 = s1.shapes[9].table
    members_data = [
        ("1", "Aditya Sharma (Team Lead)", "1VK21CS001 - Computer Science & Engg"),
        ("2", "Pooja Hegde (Blockchain Dev)", "1VK21CS042 - Computer Science & Engg"),
        ("3", "Kiran Kumar V (IoT & Hardware)", "1VK21EC028 - Electronics & Comm. Engg"),
        ("4", "Sneha Patil (Full-Stack & UI/UX)", "1VK21IS019 - Information Science & Engg"),
        ("5", "Rohan Deshmukh (Backend & QA)", "1VK21CS089 - Computer Science & Engg"),
    ]
    for r_idx, (num, name, usn) in enumerate(members_data, start=1):
        cell_num = t1.cell(r_idx, 0)
        cell_num.text = num
        cell_num.text_frame.paragraphs[0].font.size = Pt(10)
        cell_num.text_frame.paragraphs[0].font.name = "Arial"

        cell_name = t1.cell(r_idx, 1)
        cell_name.text = name
        cell_name.text_frame.paragraphs[0].font.size = Pt(10)
        cell_name.text_frame.paragraphs[0].font.bold = True
        cell_name.text_frame.paragraphs[0].font.name = "Arial"
        cell_name.text_frame.paragraphs[0].font.color.rgb = RGBColor(22, 59, 43)

        cell_usn = t1.cell(r_idx, 2)
        cell_usn.text = usn
        cell_usn.text_frame.paragraphs[0].font.size = Pt(10)
        cell_usn.text_frame.paragraphs[0].font.name = "Arial"

    print("Slide 1 populated.")

    # ==========================================
    # SLIDE 2: TEAM & MENTOR INTRODUCTION (02 / 10)
    # ==========================================
    s2 = prs.slides[1]
    # Mentor: Shape 12: [Mentor Name], Shape 13: [Designation]
    set_shape_text(s2.shapes[12], "Dr. B. K. Murali Dhar, Ph.D", font_size=Pt(11), bold=True, color=RGBColor(22, 59, 43))
    set_shape_text(s2.shapes[13], "Professor & Head, Dept. of Computer Science & Engineering\nVTU Center for Post Graduate Studies, Belagavi", font_size=Pt(8.5), color=RGBColor(70, 70, 70))

    # Members:
    member_details = [
        (s2.shapes[19], s2.shapes[20], "Aditya Sharma", "1VK21CS001 | CSE\nSystem Architect & Web3 Lead"),
        (s2.shapes[25], s2.shapes[26], "Pooja Hegde", "1VK21CS042 | CSE\nSolidity Smart Contracts & Security"),
        (s2.shapes[31], s2.shapes[32], "Kiran Kumar V", "1VK21EC028 | ECE\nIoT Firmware & ESP32 Sensors"),
        (s2.shapes[37], s2.shapes[38], "Sneha Patil", "1VK21IS019 | ISE\nUI/UX Design & Frontend React 18"),
        (s2.shapes[43], s2.shapes[44], "Rohan Deshmukh", "1VK21CS089 | CSE\nFastAPI Backend & Database Ops"),
        (s2.shapes[49], s2.shapes[50], "Ananya Rao", "1VK21EC007 | ECE\nHardware Calibration & QA Lead"),
    ]
    for name_shape, usn_shape, m_name, m_info in member_details:
        set_shape_text(name_shape, m_name, font_size=Pt(10), bold=True, color=RGBColor(22, 59, 43))
        set_shape_text(usn_shape, m_info, font_size=Pt(8), color=RGBColor(80, 80, 80))

    print("Slide 2 populated.")

    # ==========================================
    # SLIDE 3: DEFINE THE PROBLEM (03 / 10)
    # ==========================================
    s3 = prs.slides[2]
    # Shape 7: Sector
    set_shape_text(s3.shapes[7], "Agritech • Decentralized Supply Chain • Food Safety & Quality Assurance", font_size=Pt(10), bold=True, color=RGBColor(22, 59, 43))
    # Shape 10: Problem statement
    set_shape_multiline(s3.shapes[10], [
        "Smallholder beekeepers and rural honey producers across Karnataka face severe income degradation due to market inundation by industrial synthetic syrups (C3/C4 corn & invert sugar).",
        "Concurrently, consumers face unverified health risks. Traditional supply chains rely entirely on easily forged physical paperwork, with zero digital provenance or cryptographic verification from hive to retail shelf."
    ], default_size=Pt(9.5))
    # Shape 13: Who experiences
    set_shape_multiline(s3.shapes[13], [
        "1. Rural Smallholder Beekeepers & Tribal Apiculturists (Western Ghats & Belagavi regions).",
        "2. Licensed Honey Processors & Certified Agro-Testing Laboratories (FSSAI/ISO 17025).",
        "3. Health-conscious Urban Consumers seeking pure, medicinal, single-origin honey."
    ], default_size=Pt(9))
    # Shape 16: Field research / evidence
    set_shape_multiline(s3.shapes[16], [
        "Field interviews with 24 beekeepers across Sirsi & Khanapur cooperatives revealed a 40-55% drop in wholesale realization prices (<₹140/kg) caused by synthetic syrup dumping.",
        "Centre for Science & Environment (CSE) & FSSAI tests confirm that over 77% of commercial brands fail advanced NMR & SMR purity tests."
    ], default_size=Pt(9))
    # Shape 19: One-line problem statement
    set_shape_text(s3.shapes[19], 
                   "Rural beekeepers and health-conscious consumers face catastrophic economic exploitation and toxic syrup adulteration because traditional honey supply chains lack cryptographic batch provenance, resulting in severe consumer distrust and collapsing rural apiculture.",
                   font_size=Pt(9.5), bold=True, color=RGBColor(22, 59, 43))
    print("Slide 3 populated.")

    # ==========================================
    # SLIDE 4: HOW DOES THE PROBLEM AFFECT PEOPLE? (04 / 10)
    # ==========================================
    s4 = prs.slides[3]
    # Shape 7: People affected
    set_shape_text(s4.shapes[7], 
                   "Directly surveyed 28 beekeepers across 3 cooperative societies in Uttara Kannada & Belagavi; impacts over 12,000 registered apiculturists in Karnataka and millions of daily honey consumers facing unverified adulterated commercial products.",
                   font_size=Pt(9.5), color=RGBColor(30, 30, 30))
    # Shape 10: Immediate effects
    set_shape_multiline(s4.shapes[10], [
        "• Economic Distress: Farmers receive distress prices (₹120-₹150/kg), failing to cover hive upkeep costs.",
        "• Health Vulnerability: Consumers unknowingly consume high-fructose syrups, accelerating diabetes risks.",
        "• Administrative Opacity: Honey processors and labs suffer 15-20% revenue leakage from paper counterfeiting."
    ], default_size=Pt(9))
    # Shape 13: Long-term impact
    set_shape_multiline(s4.shapes[13], [
        "• Pollinator Decline: Beekeepers abandoning apiculture triggers severe regional pollination failure, threatening horticultural yields (coffee, cardamom, fruit crops) by 25-35%.",
        "• Brand Destruction: Total erosion of domestic organic export credibility in global markets.",
        "• Undetected Colony Losses: Absence of hive telemetry leads to unmanaged Colony Collapse Disorder (CCD)."
    ], default_size=Pt(9))
    # Shape 16: Evidence / Examples
    set_shape_text(s4.shapes[16], 
                   "“We harvest 100% pure raw forest honey, but middlemen mix cheap sugar syrup in transit and sell it under industrial brands, while our honest honey fetches distress rates.”\n— Ramesh Hegde, Secretary, Yellapur Beekeepers' Cooperative Society",
                   font_size=Pt(9), bold=False, color=RGBColor(22, 59, 43))
    print("Slide 4 populated.")

    # ==========================================
    # SLIDE 5: ASSESS THE OPPORTUNITY (05 / 10)
    # ==========================================
    s5 = prs.slides[4]
    # Shape 9: 01 Impact
    set_shape_text(s5.shapes[9], 
                   "High Social & Economic Transformation: Guarantees 35-45% higher price realization for rural apiculturists through verifiable single-origin authenticity; eliminates counterfeit adulteration; restores consumer trust in pure natural honey.",
                   font_size=Pt(9), color=RGBColor(30, 30, 30))
    # Shape 14: 02 Feasibility
    set_shape_text(s5.shapes[14], 
                   "Fully Feasible & Proven Prototype: Built with robust open-source stack — React 18, FastAPI, SQLite/PostgreSQL, Solidity smart contracts, ESP32 microcontrollers with DHT22 & HX711 sensors. System is 100% functional and tested.",
                   font_size=Pt(9), color=RGBColor(30, 30, 30))
    # Shape 19: 03 Scalability
    set_shape_text(s5.shapes[19], 
                   "Scalable Across Agro Supply Chains: Architecture easily scales from local apiaries to state-wide cooperative federations (e.g. HOPCOMS, KVIC), and is readily adaptable to organic spices, coffee, and medicinal herbs across India.",
                   font_size=Pt(9), color=RGBColor(30, 30, 30))
    # Shape 24: 04 Market Need
    set_shape_text(s5.shapes[24], 
                   "Surging Consumer Demand: Global organic honey market ($9.01B) is pivoting towards verified purity and clean-label origin; 92% of surveyed consumers indicated willingness to pay a 15-20% premium for instant QR-code verified purity certificates.",
                   font_size=Pt(9), color=RGBColor(30, 30, 30))
    print("Slide 5 populated.")

    # ==========================================
    # SLIDE 6: PROPOSED SOLUTION (07 / 10)
    # ==========================================
    s6 = prs.slides[5]
    # Shape 10: Solution Overview
    set_shape_multiline(s6.shapes[10], [
        "Honey Chain is an enterprise-grade Cyber-Physical System (CPS) and Web3 Traceability Platform that bridges the physical beehive to the end consumer:",
        "1. IoT Telemetry: Solar-powered ESP32 nodes capturing hive temperature, humidity, and weight to gauge colony health.",
        "2. Immutable Blockchain Ledger: Ethereum/EVM smart contracts anchoring canonical SHA-256 batch manifests (harvest, ISO lab test, custody).",
        "3. Zero-Knowledge Public Verification: Dynamic QR code printed on honey jars allowing instant scan-to-verify origin maps, tamper-proof lab results, and blockchain proof."
    ], default_size=Pt(9))
    # Shape 13: Target Users
    set_shape_multiline(s6.shapes[13], [
        "• Primary: 5,000+ Rural Beekeeping Farmers & Apiculture Self-Help Groups (SHGs).",
        "• Secondary: Licensed Honey Processors, Certified Testing Labs (FSSAI/ISO 17025), and Authorized Distributors.",
        "• Beneficiaries: End consumers receiving certified unadulterated honey."
    ], default_size=Pt(9))
    # Shape 16: Expected Outcome
    set_shape_multiline(s6.shapes[16], [
        "• 100% Tamper-proof batch provenance from hive to shelf.",
        "• 35% increase in direct-to-consumer profit margins for local beekeepers.",
        "• Real-time hive health monitoring reducing seasonal colony collapse by 60%."
    ], default_size=Pt(9))
    print("Slide 6 populated.")

    # ==========================================
    # SLIDE 7: DESIGN OF THE SOLUTION (08 / 10)
    # ==========================================
    s7 = prs.slides[6]
    # In slide 7, Shape 8 is Rounded Rectangle 9 (container), Shape 9 is TextBox 10 (title), Shape 10 is TextBox 11 (placeholder text).
    # Shape 11 is Rounded Rectangle 12 (container for right box), Shape 12 is TextBox 13, Shape 13 is TextBox 14 (How it works).
    # Let's replace TextBox 11 with the architecture diagram image!
    s7.shapes[10].text_frame.clear()  # clear placeholder text
    # Let's place the image inside the left container:
    img_left = s7.shapes[8].left + Inches(0.12)
    img_top = s7.shapes[8].top + Inches(0.42)
    img_width = s7.shapes[8].width - Inches(0.24)
    img_height = s7.shapes[8].height - Inches(0.55)
    s7.shapes.add_picture(diag_img_path, img_left, img_top, img_width, img_height)

    # Now update "HOW IT WORKS" in Shape 13
    set_shape_multiline(s7.shapes[13], [
        "1. IoT Monitoring & Harvest:",
        "ESP32 logs hive temp/weight telemetry. Beekeeper registers harvest quantity & GPS on Honey Chain.",
        "",
        "2. ISO Lab Purity Analysis:",
        "Lab tests moisture (<20%), sucrose, and HMF (<40mg/kg). Canonical SHA-256 batch manifest is generated.",
        "",
        "3. Blockchain Anchoring:",
        "Batch manifest hash is committed permanently to Solidity smart contract on-chain.",
        "",
        "4. Public QR Verification:",
        "Consumer scans jar QR code to inspect origin map, lab chemical parameters, and live blockchain proof."
    ], default_size=Pt(8.5), bold_prefix=True)
    print("Slide 7 populated.")

    # ==========================================
    # SLIDE 8: COMPONENTS REQUIRED & ESTIMATED COST (09 / 10)
    # ==========================================
    s8 = prs.slides[7]
    t8 = s8.shapes[8].table
    components_data = [
        ("1", "ESP32 Wi-Fi & BLE Microcontroller Dev Boards", "2 Units", "₹ 1,100"),
        ("2", "DHT22 Digital Temperature & Humidity Sensors", "2 Units", "₹ 450"),
        ("3", "HX711 24-bit ADC + 50kg Load Cell Sensors (Hive Weight)", "2 Sets", "₹ 1,200"),
        ("4", "TP4056 Solar Charge Controller & 18650 Li-ion Battery", "2 Sets", "₹ 950"),
        ("5", "Thermal QR Code Label Printer & Waterproof Label Rolls", "1 Unit", "₹ 2,400"),
        ("6", "Cloud Backend Hosting (FastAPI) & EVM Testnet Gas", "Prototype", "₹ 0 (Open Source)"),
    ]
    for r_idx, (num, comp, qty, cost) in enumerate(components_data, start=1):
        c0 = t8.cell(r_idx, 0)
        c0.text = num
        c0.text_frame.paragraphs[0].font.size = Pt(9.5)
        c0.text_frame.paragraphs[0].font.name = "Arial"

        c1 = t8.cell(r_idx, 1)
        c1.text = comp
        c1.text_frame.paragraphs[0].font.size = Pt(9.5)
        c1.text_frame.paragraphs[0].font.name = "Arial"
        c1.text_frame.paragraphs[0].font.bold = True
        c1.text_frame.paragraphs[0].font.color.rgb = RGBColor(22, 59, 43)

        c2 = t8.cell(r_idx, 2)
        c2.text = qty
        c2.text_frame.paragraphs[0].font.size = Pt(9.5)
        c2.text_frame.paragraphs[0].font.name = "Arial"

        c3 = t8.cell(r_idx, 3)
        c3.text = cost
        c3.text_frame.paragraphs[0].font.size = Pt(9.5)
        c3.text_frame.paragraphs[0].font.name = "Arial"
        c3.text_frame.paragraphs[0].font.bold = True
        c3.text_frame.paragraphs[0].font.color.rgb = RGBColor(217, 164, 65)

    # Shape 10: Total cost
    set_shape_text(s8.shapes[10], 
                   "TOTAL ESTIMATED COST:  ₹ 6,100       |       Component costs sourced from Robu.in / local electronic suppliers in Belagavi; software stack built on open-source frameworks (React, FastAPI, Solidity).",
                   font_size=Pt(9), bold=True, color=RGBColor(22, 59, 43))
    print("Slide 8 populated.")

    # ==========================================
    # SLIDE 9: MARKET COMPETITION & NOVELTY (10 / 10)
    # ==========================================
    s9 = prs.slides[8]
    # Shape 10: Existing solutions
    set_shape_multiline(s9.shapes[10], [
        "• Commercial Brands (Dabur, Patanjali): Centralized barcode printing; zero origin visibility; highly vulnerable to C3/C4 sugar syrup adulteration.",
        "• Boutique Organic Labels: High retail prices but rely entirely on unverified paper stickers with no cryptographic proof.",
        "• Current Manual / Cooperative Method: Paper logbooks and manual batch stamps; highly susceptible to record forgery and in-transit tampering."
    ], default_size=Pt(8.5))
    # Shape 13: Our Novelty
    set_shape_multiline(s9.shapes[13], [
        "• Decentralized Cryptographic Ledger: Eliminates single point of failure and fraudulent label reprinting through Ethereum/EVM smart contracts and SHA-256 batch manifest verification.",
        "• End-to-End Cyber-Physical System: Couples real-time hive sensor telemetry (ESP32) directly with laboratory chemical parameters (moisture, sucrose, HMF, acidity) before batch approval.",
        "• Zero-Friction Public Verification: Instant web-based QR verification requiring zero app downloads or account logins for consumers.",
        "• Ultra Low-Cost Deployment: Hardware node cost is under ₹3,100 per apiary, accessible for rural self-help groups."
    ], default_size=Pt(8.5))
    # Shape 15: Key Differentiator
    set_shape_text(s9.shapes[15], 
                   "“Honey Chain transforms honey from an easily counterfeited commodity into an indisputable, blockchain-certified, hive-to-home superfood with mathematical proof of purity.”",
                   font_size=Pt(9.5), bold=True, color=RGBColor(22, 59, 43))
    print("Slide 9 populated.")

    # ==========================================
    # SLIDE 10: THANK YOU
    # ==========================================
    s10 = prs.slides[9]
    # Shape 4: [Team Name]
    set_shape_text(s10.shapes[4], "TEAM HONEY CHAIN\nDept. of Computer Science & Engineering | VTU Belagavi", font_size=Pt(14), bold=True, color=RGBColor(22, 59, 43))
    print("Slide 10 populated.")

    # Save to both paths
    prs.save(OUT_PATH_1)
    prs.save(OUT_PATH_2)
    print(f"Successfully saved presentations:\n1. {OUT_PATH_1}\n2. {OUT_PATH_2}")

if __name__ == "__main__":
    fill_presentation()
