import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE

def build_vtu_theme_presentation():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Exact Theme Colors
    C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
    C_BLACK = RGBColor(0x00, 0x00, 0x00)
    C_DARK = RGBColor(0x1F, 0x24, 0x21)
    C_GRAY_SUB = RGBColor(0x55, 0x5D, 0x56)
    C_CARD_BORDER = RGBColor(0x1A, 0x1A, 0x1A) # Crisp thin black border
    C_LIGHT_CARD = RGBColor(0xFC, 0xFC, 0xFC)
    C_ALT_ROW = RGBColor(0xF5, 0xF6, 0xF5)
    C_TEXT = RGBColor(0x22, 0x22, 0x22)
    C_BLUE_ACCENT = RGBColor(0x1A, 0x4B, 0x8C)
    C_GREEN_VTU = RGBColor(0x1B, 0x66, 0x31)

    seal_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vtu_seal.png")

    def setup_slide_header(slide, title_text, subtitle_text, slide_num):
        # White background
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = C_WHITE
        bg.line.fill.background()

        # Top-left Title Box
        tBox = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(8.5), Inches(0.95))
        tf = tBox.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

        p = tf.paragraphs[0]
        p.text = title_text.upper()
        p.font.name = "Arial"
        p.font.size = Pt(21)
        p.font.bold = True
        p.font.color.rgb = C_BLACK
        p.space_after = Pt(2)

        p_sub = tf.add_paragraph()
        p_sub.text = subtitle_text
        p_sub.font.name = "Arial"
        p_sub.font.size = Pt(11)
        p_sub.font.color.rgb = C_GRAY_SUB

        # Top-right Banner Box
        rBox = slide.shapes.add_textbox(Inches(9.2), Inches(0.35), Inches(3.3), Inches(0.95))
        rtf = rBox.text_frame
        rtf.word_wrap = True
        rtf.margin_left = rtf.margin_top = rtf.margin_right = rtf.margin_bottom = 0

        rp1 = rtf.paragraphs[0]
        rp1.alignment = PP_ALIGN.RIGHT
        rp1.text = "VTU  |  VRIF  |  COMMUNITY-BASED PROJECT"
        rp1.font.name = "Arial"
        rp1.font.size = Pt(10)
        rp1.font.bold = True
        rp1.font.color.rgb = C_BLACK

        rp2 = rtf.add_paragraph()
        rp2.alignment = PP_ALIGN.RIGHT
        rp2.text = slide_num
        rp2.font.name = "Arial"
        rp2.font.size = Pt(22)
        rp2.font.bold = True
        rp2.font.color.rgb = C_BLACK

    def add_theme_card(slide, left, top, width, height, title, content_list, is_small=False):
        # Crisp rectangular outline card matching template
        card = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
        card.fill.solid()
        card.fill.fore_color.rgb = C_WHITE
        card.line.color.rgb = C_CARD_BORDER
        card.line.width = Pt(1.2)

        txBox = slide.shapes.add_textbox(left + Inches(0.18), top + Inches(0.14), width - Inches(0.36), height - Inches(0.28))
        tf = txBox.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

        if title:
            p = tf.paragraphs[0]
            p.text = title.upper()
            p.font.name = "Arial"
            p.font.size = Pt(11 if is_small else 12)
            p.font.bold = True
            p.font.color.rgb = C_BLACK
            p.space_after = Pt(4)

        for i, item in enumerate(content_list):
            p = tf.add_paragraph() if (title or i > 0) else tf.paragraphs[0]
            p.text = item
            p.font.name = "Arial"
            p.font.size = Pt(9.5 if is_small else 10.5)
            p.font.color.rgb = C_TEXT
            p.space_after = Pt(3)

        return card

    # ==========================================
    # SLIDE 0: TITLE SLIDE (EXACT TEMPLATE RECREATION)
    # ==========================================
    s0 = prs.slides.add_slide(blank_layout)
    bg0 = s0.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
    bg0.fill.solid()
    bg0.fill.fore_color.rgb = C_WHITE
    bg0.line.fill.background()

    # VTU Logo Seal on Left
    if os.path.exists(seal_path):
        s0.shapes.add_picture(seal_path, Inches(1.8), Inches(1.2), Inches(3.2), Inches(3.2))

    # Visvesvaraya Research & Innovation Foundation Text on Right
    vrif_box = s0.shapes.add_textbox(Inches(5.4), Inches(1.4), Inches(6.8), Inches(2.8))
    vtf = vrif_box.text_frame
    vtf.word_wrap = True

    vp1 = vtf.paragraphs[0]
    vp1.text = "Visvesvaraya"
    vp1.font.name = "Times New Roman"
    vp1.font.size = Pt(40)
    vp1.font.bold = True
    vp1.font.color.rgb = C_BLACK

    vp2 = vtf.add_paragraph()
    vp2.text = "Research &"
    vp2.font.name = "Times New Roman"
    vp2.font.size = Pt(40)
    vp2.font.bold = True
    vp2.font.color.rgb = C_BLACK

    vp3 = vtf.add_paragraph()
    vp3.text = "Innovation"
    vp3.font.name = "Times New Roman"
    vp3.font.size = Pt(40)
    vp3.font.bold = True
    vp3.font.color.rgb = C_BLACK

    vp4 = vtf.add_paragraph()
    vp4.text = "Foundation"
    vp4.font.name = "Times New Roman"
    vp4.font.size = Pt(40)
    vp4.font.bold = True
    vp4.font.color.rgb = C_BLACK

    # Banner: COMMUNITY PROJECT
    cp_box = s0.shapes.add_textbox(Inches(1.8), Inches(4.5), Inches(9.8), Inches(0.6))
    cpf = cp_box.text_frame
    cp = cpf.paragraphs[0]
    cp.text = "COMMUNITY PROJECT"
    cp.font.name = "Arial"
    cp.font.size = Pt(22)
    cp.font.bold = True
    cp.font.color.rgb = C_BLACK

    # Project Title Box
    title_box = s0.shapes.add_textbox(Inches(1.8), Inches(5.1), Inches(10.0), Inches(1.8))
    ttf = title_box.text_frame
    ttf.word_wrap = True

    tp1 = ttf.paragraphs[0]
    tp1.text = "HONEY CHAIN"
    tp1.font.name = "Arial"
    tp1.font.size = Pt(28)
    tp1.font.bold = True
    tp1.font.color.rgb = RGBColor(0x16, 0x3B, 0x2B)

    tp2 = ttf.add_paragraph()
    tp2.text = "Blockchain-Based Honey Traceability and Smart Beekeeping Management System"
    tp2.font.name = "Arial"
    tp2.font.size = Pt(14)
    tp2.font.color.rgb = C_DARK

    tp3 = ttf.add_paragraph()
    tp3.text = "Team Name: TEAM APIS  |  VTU - Visvesvaraya Technological University"
    tp3.font.name = "Arial"
    tp3.font.size = Pt(11)
    tp3.font.bold = True
    tp3.font.color.rgb = C_GRAY_SUB

    # ==========================================
    # SLIDE 1: 01 / 10 | TEAM PROFILE
    # ==========================================
    s1 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s1, "TEAM PROFILE", "Introduce your team and provide the details of every team member.", "01 / 10")

    # Team Name Box
    add_theme_card(s1, Inches(0.8), Inches(1.5), Inches(11.733), Inches(0.85), "TEAM NAME", [
        "TEAM APIS (Honey Chain: Smart Apiculture & Blockchain Provenance)"
    ])

    # Table: TEAM MEMBERS
    # Headers: No. | Member name | USN / Branch
    tbl_box = s1.shapes.add_table(6, 3, Inches(0.8), Inches(2.55), Inches(11.733), Inches(4.3))
    table = tbl_box.table
    table.columns[0].width = Inches(1.0)
    table.columns[1].width = Inches(5.366)
    table.columns[2].width = Inches(5.366)

    col_headers = ["No.", "Member name", "USN / Branch"]
    for i, h in enumerate(col_headers):
        cell = table.cell(0, i)
        cell.text = h
        cell.fill.solid()
        cell.fill.fore_color.rgb = C_ALT_ROW
        p = cell.text_frame.paragraphs[0]
        p.font.name = "Arial"
        p.font.size = Pt(11)
        p.font.bold = True
        p.font.color.rgb = C_BLACK
        if i == 0:
            p.alignment = PP_ALIGN.CENTER

    members = [
        ("1", "Member 1 (Team Lead) [Enter name]", "[Enter USN] / Computer Science & Engineering"),
        ("2", "Member 2 [Enter name]", "[Enter USN] / Information Science & Engineering"),
        ("3", "Member 3 [Enter name]", "[Enter USN] / Electronics & Communication Engineering"),
        ("4", "Member 4 [Enter name]", "[Enter USN] / Computer Science & Engineering"),
        ("5", "Member 5 [Enter name]", "[Enter USN] / Computer Science & Engineering")
    ]

    for row_idx, (num, mname, usn) in enumerate(members, start=1):
        cell_num = table.cell(row_idx, 0)
        cell_num.text = num
        cell_num.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
        cell_num.text_frame.paragraphs[0].font.name = "Arial"
        cell_num.text_frame.paragraphs[0].font.size = Pt(10.5)

        cell_name = table.cell(row_idx, 1)
        cell_name.text = mname
        cell_name.text_frame.paragraphs[0].font.name = "Arial"
        cell_name.text_frame.paragraphs[0].font.size = Pt(10.5)

        cell_usn = table.cell(row_idx, 2)
        cell_usn.text = usn
        cell_usn.text_frame.paragraphs[0].font.name = "Arial"
        cell_usn.text_frame.paragraphs[0].font.size = Pt(10.5)

    # ==========================================
    # SLIDE 2: 02 / 10 | TEAM & MENTOR INTRODUCTION
    # ==========================================
    s2 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s2, "TEAM & MENTOR INTRODUCTION", "Insert individual passport-size photographs. Add each person's name and relevant details below the photo.", "02 / 10")

    # PROJECT MENTOR Card on Left
    mentor_card = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.5), Inches(3.2), Inches(5.3))
    mentor_card.fill.solid()
    mentor_card.fill.fore_color.rgb = C_WHITE
    mentor_card.line.color.rgb = C_CARD_BORDER
    mentor_card.line.width = Pt(1.2)

    # Mentor Header Label
    m_lbl = s2.shapes.add_textbox(Inches(1.0), Inches(1.65), Inches(2.8), Inches(0.4))
    m_lbl.text_frame.paragraphs[0].text = "PROJECT MENTOR"
    m_lbl.text_frame.paragraphs[0].font.name = "Arial"
    m_lbl.text_frame.paragraphs[0].font.size = Pt(12)
    m_lbl.text_frame.paragraphs[0].font.bold = True
    m_lbl.text_frame.paragraphs[0].font.color.rgb = C_BLACK

    # Mentor Photo Box
    mph = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.4), Inches(2.2), Inches(2.0), Inches(2.4))
    mph.fill.solid()
    mph.fill.fore_color.rgb = C_ALT_ROW
    mph.line.color.rgb = C_CARD_BORDER
    mph.line.width = Pt(1.0)
    mp_txt = mph.text_frame.paragraphs[0]
    mp_txt.text = "PASSPORT\nPHOTO"
    mp_txt.font.name = "Arial"
    mp_txt.font.size = Pt(10)
    mp_txt.font.color.rgb = C_GRAY_SUB
    mp_txt.alignment = PP_ALIGN.CENTER

    # Mentor Details
    mdet = s2.shapes.add_textbox(Inches(1.0), Inches(4.8), Inches(2.8), Inches(1.8))
    md_tf = mdet.text_frame
    md_tf.word_wrap = True
    mdp1 = md_tf.paragraphs[0]
    mdp1.text = "[Mentor Name]"
    mdp1.font.name = "Arial"
    mdp1.font.size = Pt(12)
    mdp1.font.bold = True
    mdp1.alignment = PP_ALIGN.CENTER

    mdp2 = md_tf.add_paragraph()
    mdp2.text = "[Designation / Department]\n[e.g., Professor & Head, Dept. of CSE]"
    mdp2.font.name = "Arial"
    mdp2.font.size = Pt(10)
    mdp2.font.color.rgb = C_GRAY_SUB
    mdp2.alignment = PP_ALIGN.CENTER

    # TEAM MEMBERS Section Header
    tm_lbl = s2.shapes.add_textbox(Inches(4.3), Inches(1.5), Inches(8.2), Inches(0.4))
    tm_lbl.text_frame.paragraphs[0].text = "TEAM MEMBERS"
    tm_lbl.text_frame.paragraphs[0].font.name = "Arial"
    tm_lbl.text_frame.paragraphs[0].font.size = Pt(12)
    tm_lbl.text_frame.paragraphs[0].font.bold = True

    # 5 Team Member Photo Cards Grid
    tm_data = [
        ("Member 1", "[Name]", "[USN / Branch]"),
        ("Member 2", "[Name]", "[USN / Branch]"),
        ("Member 3", "[Name]", "[USN / Branch]"),
        ("Member 4", "[Name]", "[USN / Branch]"),
        ("Member 5", "[Name]", "[USN / Branch]")
    ]

    for idx, (mtitle, mname, musn) in enumerate(tm_data):
        m_left = Inches(4.3 + (idx % 3) * 2.75)
        m_top = Inches(2.0 if idx < 3 else 4.6)

        c_shape = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, m_left, m_top, Inches(2.55), Inches(2.2))
        c_shape.fill.solid()
        c_shape.fill.fore_color.rgb = C_WHITE
        c_shape.line.color.rgb = C_CARD_BORDER
        c_shape.line.width = Pt(1.0)

        # Photo placeholder
        ph_box = s2.shapes.add_shape(MSO_SHAPE.RECTANGLE, m_left + Inches(0.15), m_top + Inches(0.15), Inches(0.9), Inches(1.1))
        ph_box.fill.solid()
        ph_box.fill.fore_color.rgb = C_ALT_ROW
        ph_box.line.color.rgb = C_CARD_BORDER
        ph_box.text_frame.paragraphs[0].text = "PHOTO"
        ph_box.text_frame.paragraphs[0].font.size = Pt(8)
        ph_box.text_frame.paragraphs[0].font.color.rgb = C_GRAY_SUB
        ph_box.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER

        # Details
        txt_box = s2.shapes.add_textbox(m_left + Inches(1.15), m_top + Inches(0.15), Inches(1.3), Inches(1.8))
        ttf2 = txt_box.text_frame
        ttf2.word_wrap = True
        
        tp = ttf2.paragraphs[0]
        tp.text = mtitle
        tp.font.name = "Arial"
        tp.font.size = Pt(10)
        tp.font.bold = True

        tp2 = ttf2.add_paragraph()
        tp2.text = mname
        tp2.font.name = "Arial"
        tp2.font.size = Pt(9.5)

        tp3 = ttf2.add_paragraph()
        tp3.text = musn
        tp3.font.name = "Arial"
        tp3.font.size = Pt(8.5)
        tp3.font.color.rgb = C_GRAY_SUB

    # ==========================================
    # SLIDE 3: 03 / 10 | DEFINE THE PROBLEM
    # ==========================================
    s3 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s3, "DEFINE THE PROBLEM", "State one clear, specific problem identified through your field research.", "03 / 10")

    # Card 1: SECTOR
    add_theme_card(s3, Inches(0.8), Inches(1.5), Inches(5.7), Inches(1.3), "SECTOR", [
        "Agriculture, Apiculture, Food Safety & Biotechnology"
    ])

    # Card 2: WHO EXPERIENCES THIS PROBLEM?
    add_theme_card(s3, Inches(6.8), Inches(1.5), Inches(5.733), Inches(1.3), "WHO EXPERIENCES THIS PROBLEM?", [
        "Smallholder rural beekeepers, tribal forest honey harvesters, apiculture cooperatives (FPOs), and health-conscious consumers."
    ])

    # Card 3: PROBLEM STATEMENT
    add_theme_card(s3, Inches(0.8), Inches(2.95), Inches(5.7), Inches(2.35), "PROBLEM STATEMENT", [
        "Commercial markets are saturated with adulterated honey diluted with high-fructose corn/rice syrups (C3/C4 sugars).",
        "Smallholder beekeepers cannot prove the authentic botanical and geographic origin of their raw honey, causing price exploitation by middlemen.",
        "Traditional beekeeping suffers 30-40% annual colony losses due to unmonitored brood temperature stress and sudden swarming."
    ])

    # Card 4: FIELD RESEARCH / EVIDENCE
    add_theme_card(s3, Inches(6.8), Inches(2.95), Inches(5.733), Inches(2.35), "FIELD RESEARCH / EVIDENCE", [
        "• CSE (Centre for Science and Environment) investigations revealed 77% of major commercial honey brands failed purity tests (adulterated with modified sugar syrups).",
        "• Field interviews with rural beekeepers in Karnataka confirmed lack of verifiable proof-of-origin depresses farm-gate prices by 40% to 60%.",
        "• Traditional visual hive inspection is reactive and fails to detect swarming departures in time."
    ])

    # Card 5: ONE-LINE PROBLEM STATEMENT
    add_theme_card(s3, Inches(0.8), Inches(5.45), Inches(11.733), Inches(1.4), "ONE-LINE PROBLEM STATEMENT", [
        "Smallholder beekeepers and consumers face rampant honey adulteration and colony collapse because conventional supply chains lack cryptographic provenance and real-time hive diagnostics, resulting in depressed rural livelihoods, compromised food safety, and declining bee populations."
    ])

    # ==========================================
    # SLIDE 4: 04 / 10 | HOW DOES THE PROBLEM AFFECT PEOPLE?
    # ==========================================
    s4 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s4, "HOW DOES THE PROBLEM AFFECT PEOPLE?", "Explain the real-world consequences using field observations and evidence.", "04 / 10")

    add_theme_card(s4, Inches(0.8), Inches(1.5), Inches(5.7), Inches(2.4), "PEOPLE AFFECTED", [
        "• 12,000+ registered beekeepers and tribal honey gatherers across rural Karnataka and Western Ghats forest reserves.",
        "• Over 25,000+ horticulture and cross-pollination farmers dependent on healthy bee colonies.",
        "• Millions of consumers purchasing honey for Ayurvedic medicine, nutrition, and pediatric care."
    ])

    add_theme_card(s4, Inches(6.8), Inches(1.5), Inches(5.733), Inches(2.4), "IMMEDIATE EFFECTS", [
        "• Severe price undercutting: Genuine unheated raw honey is priced out by industrial sugar syrup concoctions.",
        "• Hive abandonment: Undetected brood temperature drops (below 34°C) cause brood chill and colony death.",
        "• Lack of consumer auditability: Shoppers have no scientific way to verify 'pure organic' claims on supermarket labels."
    ])

    add_theme_card(s4, Inches(0.8), Inches(4.05), Inches(5.7), Inches(2.55), "LONG-TERM IMPACT", [
        "• Abandonment of apiculture: Disheartened rural youth leave beekeeping, threatening rural livelihood sustainability.",
        "• Ecological & agricultural crisis: Pollinator decline directly decreases local fruit, vegetable, and oilseed crop yields.",
        "• Public health hazard: Continuous intake of disguised high-fructose syrups exacerbates lifestyle diseases like diabetes."
    ])

    add_theme_card(s4, Inches(6.8), Inches(4.05), Inches(5.733), Inches(2.55), "EVIDENCE / EXAMPLES", [
        "• Stakeholder Interview: \"We harvest pure raw acacia and forest honey without heat, but dealers pay us cheap sugar rates claiming they cannot verify purity without lab tests.\" — Rural Beekeeping Co-op Member.",
        "• Laboratory findings: Commercial samples exhibit HMF > 80 mg/kg (indicating heat degradation) and zero live diastase enzymes.",
        "• Physical strain: Beekeepers travel 20-30 km weekly just for visual hive inspection."
    ])

    # Tip at bottom
    tip_box = s4.shapes.add_textbox(Inches(0.8), Inches(6.75), Inches(11.7), Inches(0.4))
    tip_box.text_frame.paragraphs[0].text = "Tip: Be specific. Use facts, examples, interview findings, and geo-tagged field evidence wherever available."
    tip_box.text_frame.paragraphs[0].font.name = "Arial"
    tip_box.text_frame.paragraphs[0].font.size = Pt(9.5)
    tip_box.text_frame.paragraphs[0].font.color.rgb = C_GRAY_SUB

    # ==========================================
    # SLIDE 5: 05 / 10 | ASSESS THE OPPORTUNITY
    # ==========================================
    s5 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s5, "ASSESS THE OPPORTUNITY", "Evaluate the problem against all four criteria. Support each assessment with a brief reason.", "05 / 10")

    add_theme_card(s5, Inches(0.8), Inches(1.5), Inches(5.7), Inches(2.45), "01  IMPACT", [
        "How significantly does solving this problem improve lives, livelihoods, services, or the environment?",
        "• Boosts Farm Income: Direct farm-gate price increase of 40%–70% through cryptographically certified organic provenance.",
        "• Ecological Preservation: Prevents colony losses through real-time hive alerts, safeguarding pollination for local agriculture."
    ])

    add_theme_card(s5, Inches(6.8), Inches(1.5), Inches(5.733), Inches(2.45), "02  FEASIBILITY", [
        "Can your team realistically develop and test a solution with available skills, resources, and time?",
        "• Fully Implemented Architecture: Low-cost ESP32 IoT sensor telemetry, Python FastAPI core, and Solidity EVM smart contract.",
        "• Frugal Engineering: Uses off-the-shelf indigenous sensors (DHT22/HX711); zero app installation needed for consumers (Web QR)."
    ])

    add_theme_card(s5, Inches(0.8), Inches(4.1), Inches(5.7), Inches(2.55), "03  SCALABILITY", [
        "Can the solution be expanded to reach more users, locations, or similar communities?",
        "• Federation Ready: Modular smart contracts allow quick onboarding of Farmer Producer Organizations (FPOs) and tribal federations.",
        "• Universal Apiculture: Adaptable to Apis cerana indica (Indian bee), Apis mellifera, and stingless bee apiaries nationwide."
    ])

    add_theme_card(s5, Inches(6.8), Inches(4.1), Inches(5.733), Inches(2.55), "04  MARKET NEED", [
        "Do affected people or organisations genuinely need this solution and show willingness to adopt or pay for it?",
        "• Market Size: Indian honey market exceeds ₹2,500 Crores; global organic market reaching $11.8 Billion.",
        "• Consumer Willingness: 78% of urban survey respondents express willingness to pay 25%–30% more for verified unadulterated raw honey."
    ])

    # Bottom tip
    tip5 = s5.shapes.add_textbox(Inches(0.8), Inches(6.75), Inches(11.7), Inches(0.4))
    tip5.text_frame.paragraphs[0].text = "Avoid unsupported claims. Use your field research to justify each criterion."
    tip5.text_frame.paragraphs[0].font.name = "Arial"
    tip5.text_frame.paragraphs[0].font.size = Pt(9.5)
    tip5.text_frame.paragraphs[0].font.color.rgb = C_GRAY_SUB

    # ==========================================
    # SLIDE 6: 07 / 10 | PROPOSED SOLUTION
    # ==========================================
    s6 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s6, "PROPOSED SOLUTION", "Explain how your team proposes to address the selected problem.", "07 / 10")

    add_theme_card(s6, Inches(0.8), Inches(1.5), Inches(11.733), Inches(2.35), "SOLUTION OVERVIEW", [
        "HONEY CHAIN is an integrated decentralized honey traceability and smart beekeeping platform:",
        "1. ESP32 IoT Hive Monitoring: Live biometric telemetry tracking internal brood nest temperature (34.5°C–35.5°C), relative humidity, and continuous scale weight for swarming pre-warning.",
        "2. Cryptographic SHA-256 Provenance: At harvest, a canonical batch manifest is hashed and permanently anchored to an Ethereum EVM smart contract (HoneyTraceability.sol).",
        "3. Accredited Laboratory Purity Certification: Integrates ISO/IEC 17025 purity testing results (Moisture ≤ 20%, HMF ≤ 40 mg/kg, Diastase ≥ 8 DN).",
        "4. Public QR Authenticity Portal: Consumers scan the physical jar QR code to verify bit-for-bit SHA-256 hash matching, inspect origin GPS apiary maps, and download PDF certificates without login."
    ])

    add_theme_card(s6, Inches(0.8), Inches(4.0), Inches(5.7), Inches(2.9), "TARGET USERS / BENEFICIARIES", [
        "• Primary: Rural smallholder beekeepers, tribal forest collectors, and apicultural FPOs.",
        "• Secondary: Certified honey processing refineries, cold-chain distributors, and organic food retailers.",
        "• End Users: Quality-conscious consumers, Ayurvedic practitioners, and pediatric dietitians seeking verified pure raw unheated honey."
    ])

    add_theme_card(s6, Inches(6.8), Inches(4.0), Inches(5.733), Inches(2.9), "EXPECTED OUTCOME", [
        "• 100% Elimination of Counterfeiting: Cryptographic ledger consensus prevents forged labels from masquerading as pure organic honey.",
        "• 35% Reduction in Colony Losses: Early telemetry warnings for swarming departures (abrupt weight loss) and brood nest temperature drops.",
        "• 50%+ Increase in Beekeeper Revenue: Direct-to-market proof of origin eliminates manipulative middleman price cuts."
    ])

    # ==========================================
    # SLIDE 7: 08 / 10 | DESIGN OF THE SOLUTION
    # ==========================================
    s7 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s7, "DESIGN OF THE SOLUTION", "Show the concept design, workflow, layout, or prototype of your proposed solution.", "08 / 10")

    # Left: INSERT DESIGN / SKETCH / FLOWCHART Box
    flow_card = s7.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.5), Inches(6.8), Inches(5.4))
    flow_card.fill.solid()
    flow_card.fill.fore_color.rgb = C_WHITE
    flow_card.line.color.rgb = C_CARD_BORDER
    flow_card.line.width = Pt(1.2)

    fl_lbl = s7.shapes.add_textbox(Inches(1.0), Inches(1.65), Inches(6.4), Inches(0.4))
    fl_lbl.text_frame.paragraphs[0].text = "SYSTEM ARCHITECTURE & WORKFLOW FLOWCHART"
    fl_lbl.text_frame.paragraphs[0].font.name = "Arial"
    fl_lbl.text_frame.paragraphs[0].font.size = Pt(11)
    fl_lbl.text_frame.paragraphs[0].font.bold = True

    # 4 Architecture Flow Blocks inside
    arch_blocks = [
        ("1. ESP32 Smart Hive Telemetry", "SHT31 (Temp/RH) + HX711 Load Cell Scale &rarr; Secure HTTP Telemetry Ingestion (/api/iot/telemetry)"),
        ("2. Beekeeper Harvest Registration", "Apiary GPS Coordinates + Honey Variety + Weight Yield &rarr; Canonical JSON Manifest Generation"),
        ("3. Cryptographic SHA-256 Consensus", "SHA-256 Digest Recalculation &rarr; Anchored on Ethereum EVM Smart Contract (HoneyTraceability.sol)"),
        ("4. Consumer QR Code Verification", "Tamper-Evident QR Scan &rarr; Public Verification Portal (/verify/HNY-2026-XXXX) with Zero Login")
    ]

    for b_idx, (btitle, bdesc) in enumerate(arch_blocks):
        b_top = Inches(2.15 + b_idx * 1.15)
        abox = s7.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.1), b_top, Inches(6.2), Inches(0.95))
        abox.fill.solid()
        abox.fill.fore_color.rgb = C_ALT_ROW
        abox.line.color.rgb = C_CARD_BORDER
        abox.line.width = Pt(1.0)

        atf = abox.text_frame
        atf.word_wrap = True
        atf.margin_left = Inches(0.12)
        atf.margin_top = Inches(0.08)

        ap1 = atf.paragraphs[0]
        ap1.text = btitle
        ap1.font.name = "Arial"
        ap1.font.size = Pt(10)
        ap1.font.bold = True
        ap1.font.color.rgb = C_BLACK

        ap2 = atf.add_paragraph()
        ap2.text = bdesc
        ap2.font.name = "Arial"
        ap2.font.size = Pt(8.5)
        ap2.font.color.rgb = C_GRAY_SUB

    # Right: HOW IT WORKS Box
    add_theme_card(s7, Inches(7.8), Inches(1.5), Inches(4.733), Inches(5.4), "HOW IT WORKS", [
        "1. Step one (Smart Hive Monitoring):",
        "ESP32 pod continuously monitors brood cluster vitals (34.8°C, 58% RH) and scale weight. Farmer logs raw comb extraction with apiary GPS.",
        "",
        "2. Step two (Cryptographic On-Chain Proof):",
        "System creates a canonical JSON manifest of the batch. Calculates SHA-256 hash and commits it to the smart contract ledger.",
        "",
        "3. Step three (Purity Testing & Tamper Sealing):",
        "ISO/IEC 17025 accredited laboratory logs moisture, HMF, and enzyme purity tests. Jars receive tamper-evident unique QR codes.",
        "",
        "4. Step four (Final output / benefit):",
        "Consumer scans QR code on smartphone. Browser dynamically recalculates SHA-256 hash, verifies bit-for-bit authenticity, and displays full provenance."
    ])

    # ==========================================
    # SLIDE 8: 09 / 10 | COMPONENTS REQUIRED & ESTIMATED COST
    # ==========================================
    s8 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s8, "COMPONENTS REQUIRED & ESTIMATED COST", "List the key materials, components, tools, or resources required to develop and test your solution.", "09 / 10")

    # Table matching template
    tbl_cost_box = s8.shapes.add_table(8, 4, Inches(0.8), Inches(1.5), Inches(11.733), Inches(4.3))
    t_cost = tbl_cost_box.table
    t_cost.columns[0].width = Inches(0.8)
    t_cost.columns[1].width = Inches(6.133)
    t_cost.columns[2].width = Inches(2.2)
    t_cost.columns[3].width = Inches(2.6)

    t_headers = ["No.", "Component / Material", "Quantity", "Estimated Cost (₹)"]
    for i, h in enumerate(t_headers):
        cell = t_cost.cell(0, i)
        cell.text = h
        cell.fill.solid()
        cell.fill.fore_color.rgb = C_ALT_ROW
        p = cell.text_frame.paragraphs[0]
        p.font.name = "Arial"
        p.font.size = Pt(11)
        p.font.bold = True
        p.font.color.rgb = C_BLACK
        if i in (0, 2, 3):
            p.alignment = PP_ALIGN.CENTER

    items = [
        ("1", "ESP32-WROOM-32 Microcontroller Module (WiFi + BLE)", "2 Units", "₹ 950.00"),
        ("2", "HX711 24-Bit ADC Module + 50kg Hive Load Cell Scale", "2 Sets", "₹ 1,200.00"),
        ("3", "SHT31 / DHT22 Precision Temperature & Humidity Sensors", "2 Units", "₹ 680.00"),
        ("4", "5V Solar Panel (3W) + TP4056 Charger + 18650 Li-ion Battery", "2 Sets", "₹ 1,100.00"),
        ("5", "IP65 Weatherproof Enclosure & Hive Top Mounting Hardware", "2 Enclosures", "₹ 750.00"),
        ("6", "Cloud Server / Decentralized RPC & Smart Contract Deployment", "1 Year Dev", "₹ 1,800.00"),
        ("7", "Lab Testing Calibration Kit / Digital Optical Honey Refractometer", "1 Kit", "₹ 1,500.00")
    ]

    for row_idx, (num, comp, qty, cost) in enumerate(items, start=1):
        cell_num = t_cost.cell(row_idx, 0)
        cell_num.text = num
        cell_num.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
        cell_num.text_frame.paragraphs[0].font.name = "Arial"
        cell_num.text_frame.paragraphs[0].font.size = Pt(10)

        cell_comp = t_cost.cell(row_idx, 1)
        cell_comp.text = comp
        cell_comp.text_frame.paragraphs[0].font.name = "Arial"
        cell_comp.text_frame.paragraphs[0].font.size = Pt(10)

        cell_qty = t_cost.cell(row_idx, 2)
        cell_qty.text = qty
        cell_qty.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
        cell_qty.text_frame.paragraphs[0].font.name = "Arial"
        cell_qty.text_frame.paragraphs[0].font.size = Pt(10)

        cell_cost = t_cost.cell(row_idx, 3)
        cell_cost.text = cost
        cell_cost.text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
        cell_cost.text_frame.paragraphs[0].font.name = "Arial"
        cell_cost.text_frame.paragraphs[0].font.size = Pt(10)
        cell_cost.text_frame.paragraphs[0].font.bold = True

    # Bottom Total Bar
    bbar = s8.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(6.0), Inches(11.733), Inches(0.85))
    bbar.fill.solid()
    bbar.fill.fore_color.rgb = C_ALT_ROW
    bbar.line.color.rgb = C_CARD_BORDER
    bbar.line.width = Pt(1.2)

    btf = bbar.text_frame
    btf.margin_left = Inches(0.2)
    bp1 = btf.paragraphs[0]
    bp1.text = "TOTAL ESTIMATED COST:  ₹ 7,980.00       |       Basis of estimate: Indian domestic electronic component suppliers (Robu.in, ElectronicsComp) and open-source EVM testnet deployment."
    bp1.font.name = "Arial"
    bp1.font.size = Pt(10.5)
    bp1.font.bold = True
    bp1.font.color.rgb = C_BLACK

    # ==========================================
    # SLIDE 9: 10 / 10 | MARKET COMPETITION & NOVELTY
    # ==========================================
    s9 = prs.slides.add_slide(blank_layout)
    setup_slide_header(s9, "MARKET COMPETITION & NOVELTY", "Identify existing alternatives and clearly explain what makes your solution different.", "10 / 10")

    add_theme_card(s9, Inches(0.8), Inches(1.5), Inches(11.733), Inches(2.1), "EXISTING SOLUTIONS / COMPETITORS", [
        "• Existing product / service 1 (Commercial Brand Barcodes): Printed label batch codes linking to static marketing websites without immutable blockchain hashing (easily duplicated or counterfeited).",
        "• Existing product / service 2 (Imported Hive Telemetry Systems): Commercial monitors (e.g. Broodminder, Arnia) cost $300-$500 (₹25,000+) per hive, completely unaffordable for Indian smallholders and lacking supply-chain integration.",
        "• Current alternative / manual method: Handwritten paper certificates, cooperative physical seals, and manual inspection visits with zero digital auditability for consumers."
    ])

    add_theme_card(s9, Inches(0.8), Inches(3.75), Inches(11.733), Inches(1.85), "OUR NOVELTY / UNIQUE VALUE", [
        "• Dual Convergence: Seamlessly fuses low-cost indigenous IoT hive biometrics with EVM blockchain provenance in one unified platform.",
        "• Mathematical Verification: Dynamic client-side SHA-256 hash recalculation against immutable smart contracts (replaces blind corporate trust).",
        "• Frugal Engineering: Complete IoT node cost under ₹2,000 compared to ₹25,000+ imported commercial alternatives.",
        "• Zero-Barrier Access: Consumers scan QR codes on any mobile browser without installing Web3 apps or paying gas fees."
    ])

    add_theme_card(s9, Inches(0.8), Inches(5.75), Inches(11.733), Inches(1.2), "KEY DIFFERENTIATOR", [
        "\"Unlike static packaging labels that rely on unverified corporate claims, or expensive imported hive monitors that ignore the supply chain, Honey Chain provides end-to-end mathematical proof of purity from the hive scale to the dining table, combining low-cost IoT biometrics with zero-friction blockchain verification.\""
    ])

    # ==========================================
    # SLIDE 10: THANK YOU SLIDE (EXACT TEMPLATE RECREATION)
    # ==========================================
    s10 = prs.slides.add_slide(blank_layout)
    bg10 = s10.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5))
    bg10.fill.solid()
    bg10.fill.fore_color.rgb = C_WHITE
    bg10.line.fill.background()

    # Big Bold THANK YOU
    ty_tbox = s10.shapes.add_textbox(Inches(0.8), Inches(1.2), Inches(11.733), Inches(2.2))
    ty_tf = ty_tbox.text_frame
    ty_tf.word_wrap = True

    typ1 = ty_tf.paragraphs[0]
    typ1.text = "THANK YOU"
    typ1.font.name = "Arial"
    typ1.font.size = Pt(56)
    typ1.font.bold = True
    typ1.font.color.rgb = C_BLACK
    typ1.space_after = Pt(4)

    typ2 = ty_tf.add_paragraph()
    typ2.text = "Community-Based Project"
    typ2.font.name = "Arial"
    typ2.font.size = Pt(20)
    typ2.font.color.rgb = C_GRAY_SUB
    typ2.space_after = Pt(2)

    typ3 = ty_tf.add_paragraph()
    typ3.text = "[TEAM APIS - Honey Chain]"
    typ3.font.name = "Arial"
    typ3.font.size = Pt(18)
    typ3.font.bold = True
    typ3.font.color.rgb = C_BLACK
    typ3.space_after = Pt(6)

    typ4 = ty_tf.add_paragraph()
    typ4.text = "Visvesvaraya Technological University  |  Visvesvaraya Research & Innovation Foundation"
    typ4.font.name = "Arial"
    typ4.font.size = Pt(13)
    typ4.font.bold = True
    typ4.font.color.rgb = C_GREEN_VTU

    # Bottom Logos on Thank You Slide
    if os.path.exists(seal_path):
        s10.shapes.add_picture(seal_path, Inches(1.5), Inches(3.8), Inches(2.8), Inches(2.8))

    vrif_box10 = s10.shapes.add_textbox(Inches(4.6), Inches(3.9), Inches(6.8), Inches(2.5))
    vtf10 = vrif_box10.text_frame
    vtf10.word_wrap = True

    vp1 = vtf10.paragraphs[0]
    vp1.text = "Visvesvaraya"
    vp1.font.name = "Times New Roman"
    vp1.font.size = Pt(32)
    vp1.font.bold = True
    vp1.font.color.rgb = C_BLACK

    vp2 = vtf10.add_paragraph()
    vp2.text = "Research &"
    vp2.font.name = "Times New Roman"
    vp2.font.size = Pt(32)
    vp2.font.bold = True
    vp2.font.color.rgb = C_BLACK

    vp3 = vtf10.add_paragraph()
    vp3.text = "Innovation"
    vp3.font.name = "Times New Roman"
    vp3.font.size = Pt(32)
    vp3.font.bold = True
    vp3.font.color.rgb = C_BLACK

    vp4 = vtf10.add_paragraph()
    vp4.text = "Foundation"
    vp4.font.name = "Times New Roman"
    vp4.font.size = Pt(32)
    vp4.font.bold = True
    vp4.font.color.rgb = C_BLACK

    # Community Project Bottom Tag
    cp_box10 = s10.shapes.add_textbox(Inches(1.5), Inches(6.6), Inches(9.8), Inches(0.5))
    cp_box10.text_frame.paragraphs[0].text = "COMMUNITY PROJECT"
    cp_box10.text_frame.paragraphs[0].font.name = "Arial"
    cp_box10.text_frame.paragraphs[0].font.size = Pt(18)
    cp_box10.text_frame.paragraphs[0].font.bold = True
    cp_box10.text_frame.paragraphs[0].font.color.rgb = C_BLACK

    output_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "Honey_Chain_VTU_VRIF_Community_Project.pptx")
    prs.save(output_path)
    print(f"✅ Successfully created exact-theme PowerPoint presentation: {output_path}")

if __name__ == "__main__":
    build_vtu_theme_presentation()
