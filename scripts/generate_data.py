"""Regenerates the fake data in data/*.js and the sample CV PDFs in samples/cv/.
Run: python3 scripts/generate_data.py   (needs: pip install reportlab)
Everything here is invented. Never put real people's data in this repo."""
import json, os, random
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.lib.utils import simpleSplit

random.seed(7)
ROOT = os.path.join(os.path.dirname(__file__), "..")
DATA = os.path.join(ROOT, "data")
CVDIR = os.path.join(ROOT, "samples", "cv")
os.makedirs(DATA, exist_ok=True)
os.makedirs(CVDIR, exist_ok=True)

school = {
    "name": "Sunrise Valley School",
    "city": "Ahmedabad",
    "board": "CBSE",
    "academicYear": "2026-27",
    "today": "2026-11-21",
    "periods": ["P1 8:00", "P2 8:45", "P3 9:30", "P4 10:30", "P5 11:15", "P6 12:00"],
    "days": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
}

openings = [
    {
        "id": "OP1", "title": "Science Teacher (Classes 6-8)", "subject": "Science", "classes": "6-8",
        "type": "Full-time", "postedOn": "2026-11-02", "status": "Open", "openings": 1,
        "mustHaves": ["B.Sc or M.Sc in a science subject", "B.Ed", "2+ years teaching middle school"],
        "niceToHaves": ["Lab-based / activity-led teaching", "CBSE experience", "Can coordinate the science club"],
        "rubric": [
            {"name": "Subject qualification", "weight": 25, "guide": "Science degree; M.Sc scores higher"},
            {"name": "Teacher training", "weight": 20, "guide": "B.Ed or equivalent; recent CTET is a plus"},
            {"name": "Relevant experience", "weight": 25, "guide": "Years teaching Classes 6-8, ideally CBSE"},
            {"name": "Hands-on teaching", "weight": 15, "guide": "Evidence of labs, projects, activity-based learning"},
            {"name": "Communication", "weight": 15, "guide": "Clarity and warmth in the intro recording or about-me text"},
        ],
    },
    {
        "id": "OP2", "title": "Mathematics Teacher (Classes 9-10)", "subject": "Mathematics", "classes": "9-10",
        "type": "Full-time", "postedOn": "2026-11-10", "status": "Open", "openings": 1,
        "mustHaves": ["B.Sc/M.Sc Mathematics", "B.Ed", "3+ years teaching Classes 9-10"],
        "niceToHaves": ["Board exam results track record", "Olympiad coaching", "Uses GeoGebra / digital tools"],
        "rubric": [
            {"name": "Subject qualification", "weight": 25, "guide": "Maths degree; M.Sc scores higher"},
            {"name": "Teacher training", "weight": 15, "guide": "B.Ed or equivalent"},
            {"name": "Board-class experience", "weight": 30, "guide": "Years teaching Classes 9-10 and board results"},
            {"name": "Extras", "weight": 15, "guide": "Olympiad, remedial programmes, digital tools"},
            {"name": "Communication", "weight": 15, "guide": "Clarity and warmth in the intro recording or about-me text"},
        ],
    },
]

def leader_rubric(group_guide, edu_guide):
    return [
        {"name": "Experience leading a group of institutions", "weight": 35, "guide": group_guide},
        {"name": "Education background & expertise", "weight": 25, "guide": edu_guide},
        {"name": "Long-term commitment", "weight": 20,
         "guide": "Years spent in each organisation and growth within it (worked out by the app). Gaps between jobs are not counted against anyone"},
        {"name": "Professional reputation", "weight": 20,
         "guide": "Only professional evidence in the CV: publications, conference talks, awards, board or committee roles. Not social status, connections or online popularity"},
    ]


openings += [
    {
        "id": "OP3", "title": "Director (Group of Schools)", "subject": "Leadership", "classes": "All", "track": "leadership",
        "type": "Full-time", "postedOn": "2026-11-14", "status": "Open", "openings": 1,
        "mustHaves": ["Master's degree in Education or a related field", "10+ years in school leadership", "Has led more than one school or campus"],
        "niceToHaves": ["PhD / Ed.D", "CBSE affiliation and inspection experience", "Experience opening a new campus"],
        "rubric": leader_rubric("Years leading several schools or campuses; size (students, staff, budget); results achieved across the group",
                                "Relevant degrees (M.Ed, PhD, management); curriculum, accreditation and CBSE expertise"),
    },
    {
        "id": "OP4", "title": "Chief Education Officer", "subject": "Leadership", "classes": "All", "track": "leadership",
        "type": "Full-time", "postedOn": "2026-11-14", "status": "Open", "openings": 1,
        "mustHaves": ["Master's degree in Education or a subject discipline", "10+ years in academic leadership", "Set academic direction across several schools"],
        "niceToHaves": ["PhD / Ed.D", "Teacher-training programme design", "NEP 2020 implementation experience"],
        "rubric": leader_rubric("Years setting academic standards, curriculum and teacher development across several schools; measurable learning results",
                                "Degrees in education or a subject; depth in curriculum, assessment, pedagogy and teacher training"),
    },
    {
        "id": "OP5", "title": "Administrator (Group of Schools)", "subject": "Administration", "classes": "All", "track": "leadership",
        "type": "Full-time", "postedOn": "2026-11-16", "status": "Open", "openings": 1,
        "mustHaves": ["Degree in management, commerce or a related field", "8+ years in school or institutional administration", "Has run operations for more than one campus"],
        "niceToHaves": ["MBA / PG Diploma in Education Management", "CBSE and state compliance know-how", "Experience with school ERP systems"],
        "rubric": leader_rubric("Years running operations, finance, admissions, HR and compliance across several campuses; scale handled",
                                "Management, finance or education-management qualifications; compliance and school-operations expertise"),
    },
]

# ---------------- staff + timetable (for the panel scheduler) ----------------
staff = [
    {"id": "S01", "name": "Dr. Meera Iyer", "role": "Principal", "subject": None},
    {"id": "S02", "name": "Rakesh Shah", "role": "Vice Principal", "subject": "Mathematics"},
    {"id": "S03", "name": "Anjali Desai", "role": "HOD Science", "subject": "Science"},
    {"id": "S04", "name": "Farhan Khan", "role": "HOD Mathematics", "subject": "Mathematics"},
    {"id": "S05", "name": "Priya Nair", "role": "Teacher", "subject": "Science"},
    {"id": "S06", "name": "Kunal Mehta", "role": "Teacher", "subject": "Science"},
    {"id": "S07", "name": "Sneha Kulkarni", "role": "Teacher", "subject": "Mathematics"},
    {"id": "S08", "name": "Vikram Rao", "role": "Teacher", "subject": "English"},
    {"id": "S09", "name": "Pooja Trivedi", "role": "Teacher", "subject": "Social Science"},
    {"id": "S10", "name": "Harsh Patel", "role": "Admin Officer", "subject": None},
]
for s in staff:
    s["phone"] = f"98{random.randint(10000000, 99999999)}"
    s["email"] = s["name"].lower().replace("dr. ", "").replace(" ", ".") + "@sunrisevalley.example"
    busy_per_day = {"Principal": 2, "Vice Principal": 3, "Admin Officer": 0}.get(s["role"], 4 if s["role"].startswith("HOD") else 5)
    # timetable[day] = list of 6 values: class id it teaches, or null if free
    tt = {}
    for d in school["days"]:
        slots = [None] * 6
        n = busy_per_day if d != "Sat" else min(busy_per_day, 3)
        for p in random.sample(range(6), n):
            slots[p] = random.choice(["6A", "6B", "7A", "7B", "8A", "8B", "9A", "9B", "10A", "10B"]) if s["subject"] else "Admin"
        tt[d] = slots
    s["timetable"] = tt

# ---------------- candidates ----------------
profiles = [
    # name, opening, degree, bed, years, current school, board, highlights, stage, about
    ("Ritika Sharma", "OP1", "M.Sc Chemistry, Gujarat University (2016)", True, 6, "Green Meadows School, Ahmedabad", "CBSE",
     ["Runs a weekly hands-on science lab for Classes 6-8", "Coordinated district science fair; 3 student projects selected at state level", "CTET qualified (2019)"],
     "Interview", "I love turning the lab into a playground. My students build circuits and grow crystals before they ever see a formula."),
    ("Aman Verma", "OP1", "B.Sc Physics, MS University Baroda (2019)", True, 3, "St. Xavier's Primary Wing, Vadodara", "GSEB",
     ["Teaches Science to Classes 6-7", "Built low-cost demo kits from recycled material", "Moving to Ahmedabad in December"],
     "Shortlisted", "I teach science with everyday objects. I am relocating to Ahmedabad and looking for a CBSE school."),
    ("Neha Joshi", "OP1", "B.Sc Biology, Mumbai University (2012)", False, 9, "Tutor (self-employed), Ahmedabad", "Mixed",
     ["Private tuition for Classes 6-10 since 2015", "Taught at Bright Future Academy 2012-2015", "Career break 2019-2021 (family)"],
     "Applied", "After a break for family I have been tutoring. I want to return to a classroom full-time."),
    ("Siddharth Iyer", "OP1", "M.Sc Physics, IIT Gandhinagar (2021)", False, 1, "Research Assistant, PRL Ahmedabad", "-",
     ["Physics research background, 2 papers", "Volunteers teaching at a weekend STEM club", "Planning to start B.Ed in 2027"],
     "Applied", "I want to move from research into teaching and make physics feel less scary for younger students."),
    ("Farzana Shaikh", "OP1", "B.Sc Chemistry, Gujarat University (2014)", True, 8, "Delhi Public School (Middle Wing), Gandhinagar", "CBSE",
     ["Science teacher for Classes 6-8 for 8 years", "Mentor for new teachers in the science department", "Trained in inquiry-based learning (CBSE workshop 2023)"],
     "Demo lesson", "I enjoy mentoring young teachers and designing inquiry-based lessons that follow the NCERT syllabus closely."),
    ("Rahul Bhatt", "OP1", "B.Sc Zoology, Saurashtra University (2018)", True, 4, "Shanti Vidya Mandir, Rajkot", "GSEB",
     ["Teaches Science and EVS to Classes 5-7", "Runs the school garden project", "Fluent in Gujarati, Hindi, English"],
     "Rejected", "I bring nature into the classroom through our school garden."),
    ("Kavita Menon", "OP2", "M.Sc Mathematics, University of Kerala (2010)", True, 12, "Kendriya Vidyalaya, Ahmedabad Cantt", "CBSE",
     ["Teaches Mathematics to Classes 9-10 for 10 years", "Board results: class average 86% (2025)", "Olympiad coach - 4 RMO qualifiers"],
     "Interview", "Board classes are my comfort zone. I focus on concepts first and practice second."),
    ("Jay Patel", "OP2", "B.Sc Mathematics, Gujarat University (2020)", True, 3, "Udgam Learning Centre, Ahmedabad", "CBSE",
     ["Teaches Mathematics to Classes 8-10", "Uses GeoGebra and Desmos in every unit", "Runs a remedial maths programme"],
     "Shortlisted", "I use visual tools so that algebra and geometry stop being scary."),
    ("Ishita Ghosh", "OP2", "M.Sc Applied Mathematics, Jadavpur University (2015)", True, 7, "Calcutta International School", "ICSE",
     ["ICSE Mathematics, Classes 8-10", "Board results: 92% class average (2024)", "Relocating to Ahmedabad (spouse transfer)"],
     "Applied", "Moving to Ahmedabad with my family and keen to work with a CBSE school."),
    ("Mohit Agarwal", "OP2", "B.Tech Mechanical, Nirma University (2017)", False, 2, "Coaching institute, Ahmedabad", "-",
     ["JEE foundation coaching for Classes 9-10", "Corporate job 2017-2023", "Strong problem-solving, new to school teaching"],
     "Applied", "I left engineering to teach. I coach JEE foundation batches and want a school role."),
    ("Bhavna Pandya", "OP2", "B.Sc Mathematics, HNG University (2008)", True, 15, "Government Higher Secondary School, Patan", "GSEB",
     ["Mathematics for Classes 9-12, 15 years", "District award for best teacher (2022)", "Prefers Gujarati-medium instruction"],
     "Offer", "Fifteen years of teaching board classes. I am looking for a new challenge in a city school."),
    ("Arjun Reddy", "OP2", "M.Sc Mathematics, University of Hyderabad (2019)", True, 4, "Oakridge International, Hyderabad", "CBSE",
     ["Mathematics for Classes 9-10", "Built a question bank of 1,200 board-style problems", "Interested in leading the maths club"],
     "Applied", "I like structured practice and building good question banks."),
]

stage_dates = {"Applied": 3, "Shortlisted": 8, "Demo lesson": 12, "Interview": 14, "Offer": 18, "Rejected": 9}
candidates = []
cv_for = {0, 2, 3, 6, 7, 9}  # seed candidates that come with a CV file
for i, (name, op, degree, bed, yrs, school_name, board, highlights, stage, about) in enumerate(profiles):
    cid = f"C{101 + i}"
    first = name.split()[0].lower()
    applied = f"2026-11-{max(3, 21 - stage_dates[stage] - random.randint(0, 3)):02d}"
    c = {
        "id": cid, "openingId": op, "name": name,
        "email": f"{first}.{name.split()[-1].lower()}@mail.example",
        "phone": f"9{random.randint(100000000, 999999999)}",
        "experienceYears": yrs, "currentSchool": school_name, "qualification": degree, "bEd": bed,
        "aboutMe": about, "transcript": "",
        "stage": stage, "appliedOn": applied, "source": random.choice(["Website", "Referral", "LinkedIn", "Naukri", "Walk-in"]),
        "cv": None, "recording": None, "notes": [], "ai": {},
    }
    if i in cv_for:
        fname = f"{cid}-{first}.pdf"
        c["cv"] = {"name": fname, "kind": "static", "path": f"samples/cv/{fname}"}
    candidates.append((c, degree, bed, yrs, school_name, board, highlights))


def write_cv(path, name, email, phone, degree, bed, yrs, school_name, board, highlights, subject):
    pdf = canvas.Canvas(path, pagesize=A4)
    w, h = A4
    y = h - 25 * mm
    pdf.setFont("Helvetica-Bold", 20); pdf.drawString(20 * mm, y, name); y -= 8 * mm
    pdf.setFont("Helvetica", 10); pdf.drawString(20 * mm, y, f"{email}  |  +91 {phone}  |  Ahmedabad"); y -= 12 * mm

    def section(title):
        nonlocal y
        pdf.setFont("Helvetica-Bold", 12); pdf.drawString(20 * mm, y, title.upper()); y -= 2 * mm
        pdf.line(20 * mm, y, w - 20 * mm, y); y -= 6 * mm
        pdf.setFont("Helvetica", 10.5)

    def line(text, indent=0):
        nonlocal y
        pdf.drawString((20 + indent) * mm, y, text); y -= 5.5 * mm

    section("Profile")
    line(f"{subject} teacher with {yrs} year{'s' if yrs != 1 else ''} of experience. Currently at {school_name} ({board}).")
    y -= 3 * mm
    section("Education")
    line(degree)
    line("B.Ed, Gujarat University" if bed else "B.Ed: not yet completed")
    y -= 3 * mm
    section("Experience")
    line(f"{school_name}  -  {yrs} yrs")
    for hl in highlights:
        line("- " + hl, 4)
    y -= 3 * mm
    section("Skills")
    line("Lesson planning, classroom management, parent communication, Google Classroom, MS Office")
    line("Languages: English, Hindi, Gujarati")
    y -= 3 * mm
    section("References")
    line("Available on request")
    pdf.showPage(); pdf.save()


subjects = {"OP1": "Science", "OP2": "Mathematics"}
out = []
for c, degree, bed, yrs, school_name, board, highlights in candidates:
    if c["cv"]:
        write_cv(os.path.join(CVDIR, c["cv"]["name"]), c["name"], c["email"], c["phone"], degree, bed, yrs, school_name, board, highlights, subjects[c["openingId"]])
    out.append(c)

# Extra CVs for workshop participants to upload through the apply form
extra = [
    ("Tanvi Kapoor", "Science", "M.Sc Biotechnology, Nirma University (2017)", True, 5, "Anand Niketan, Ahmedabad", "CBSE",
     ["Science for Classes 6-8; class teacher of 7B", "Started an eco-club that cut school plastic use by 40%", "CTET qualified (2018)"]),
    ("Devansh Trivedi", "Science", "B.Sc Physics, Gujarat University (2022)", False, 1, "Teach For India Fellow, Pune", "State board",
     ["Two-year fellowship teaching Classes 5-7", "Designed activity-based science units", "B.Ed admission confirmed for 2027"]),
    ("Sana Mirza", "Mathematics", "M.Sc Mathematics, Aligarh Muslim University (2013)", True, 10, "Delhi Public School, Bopal", "CBSE",
     ["Mathematics for Classes 9-10, 8 years", "Board results: 89% class average (2025)", "Leads the school's Vedic maths club"]),
    ("Karan Malhotra", "Mathematics", "B.Com, Delhi University (2016)", False, 4, "Online tutor (freelance)", "-",
     ["Online maths tutoring for Classes 6-10", "No formal B.Ed", "Strong with digital tools and video lessons"]),
]
for i, (name, subj, degree, bed, yrs, school_name, board, highlights) in enumerate(extra):
    first = name.split()[0].lower()
    write_cv(os.path.join(CVDIR, f"upload-{i+1}-{first}.pdf"), name, f"{first}@mail.example",
             f"9{random.randint(100000000, 999999999)}", degree, bed, yrs, school_name, board, highlights, subj)

# ---------------- leadership candidates (own random generator so the teacher data above doesn't change) ----------------
lr = random.Random(11)
leaders = [
    # name, opening, stage, about, current org, years, qualification, education lines, roles [(title, org, start, end or None, bullets)], extras
    ("Dr. Sunita Bhargava", "OP3", "Shortlisted",
     "I have spent twelve years helping a group of schools grow while keeping teaching quality the same on every campus.",
     "Pragati Education Trust (8 schools), Vadodara", 22, "Ph.D. Education, MS University Baroda (2011)",
     ["Ph.D. Education, MS University Baroda (2011)", "M.Ed, Gujarat University (2004)", "B.Ed, Gujarat University (2002)"],
     [("Regional Academic Director (8 schools, 9,500 students)", "Pragati Education Trust, Vadodara", 2014, None,
       ["Opened 2 new CBSE campuses; all 8 schools passed CBSE inspection", "Built a common lesson-planning system for 600 teachers"]),
      ("Principal", "Pragati Public School, Vadodara", 2008, 2014, ["Board results rose from 78% to 91% average"]),
      ("Coordinator, then Teacher (Science)", "Navrachana School, Vadodara", 2004, 2008, [])],
     ["Publications: 3 articles in a national education journal on school-network quality",
      "Speaker, state principals' conference (2023, 2025)", "Member, district school-safety committee"]),
    ("Rohan Kapadia", "OP4", "Applied",
     "I like building academic systems that work at scale, from curriculum maps to teacher coaching.",
     "BrightPath Schools (12 schools), Pune", 16, "MBA, Symbiosis Pune (2014); M.A. English (2009)",
     ["MBA, Symbiosis Pune (2014)", "M.A. English, Pune University (2009)", "B.Ed, Pune University (2010)"],
     [("Head of Academics (12 schools)", "BrightPath Schools, Pune", 2024, None, ["Rolled out a new assessment framework across 12 schools"]),
      ("Academic Lead, West Region (5 schools)", "Lumen School Network, Mumbai", 2022, 2024, ["Ran teacher-training for 300 teachers"]),
      ("Curriculum Manager", "EduSpark (education company), Mumbai", 2020, 2022, ["Designed digital curriculum used by 40 partner schools"]),
      ("Vice Principal", "Horizon International School, Pune", 2018, 2020, []),
      ("Teacher (English)", "Horizon International School, Pune", 2010, 2018, [])],
     ["Certificate in Instructional Design (2021)", "Conducted NEP 2020 workshops for school leaders"]),
    ("Meenakshi Pillai", "OP5", "Applied",
     "After a break to care for a parent I returned to school administration. I enjoy making campuses run smoothly.",
     "Sarvodaya Schools Trust (4 campuses), Surat", 13, "M.Com, Veer Narmad South Gujarat University (2007); PG Diploma in School Management (2020)",
     ["M.Com, Veer Narmad South Gujarat University (2007)", "PG Diploma in School Management (2020)"],
     [("Administrative Head (4 campuses)", "Sarvodaya Schools Trust, Surat", 2019, None,
       ["Moved fee collection and admissions for 4 campuses onto one school ERP", "Handles CBSE and state compliance filings"]),
      ("Administrative Officer", "Sarvodaya Schools Trust, Surat", 2008, 2016, ["Managed accounts and transport for 2 campuses"])],
     ["Career break 2016-2019 (caring for a parent)", "Trained 25 office staff on the new ERP"]),
    ("Imran Qureshi", "OP3", "Applied",
     "Fifteen years leading one school taught me that good leadership is about people. I am ready to lead more than one campus.",
     "Al-Noor English School, Bharuch", 20, "M.Ed, Gujarat University (2008)",
     ["M.Ed, Gujarat University (2008)", "M.Sc Mathematics, Gujarat University (2004)", "B.Ed, Gujarat University (2005)"],
     [("Principal", "Al-Noor English School, Bharuch", 2011, None,
       ["Grew enrolment from 700 to 1,400 students", "Led the school's CBSE affiliation in 2014"]),
      ("Teacher (Mathematics), then Head of Department", "Bharuch Public School, Bharuch", 2006, 2011, [])],
     ["CBSE resource person for teacher training (2018-2025)", "Award: district best principal (2021)"]),
]


def write_leader_cv(path, name, email, phone, about, education, roles, extras):
    pdf = canvas.Canvas(path, pagesize=A4, invariant=1)
    w, h = A4
    y = h - 25 * mm
    pdf.setFont("Helvetica-Bold", 20); pdf.drawString(20 * mm, y, name); y -= 8 * mm
    pdf.setFont("Helvetica", 10); pdf.drawString(20 * mm, y, f"{email}  |  +91 {phone}"); y -= 12 * mm

    def section(title):
        nonlocal y
        pdf.setFont("Helvetica-Bold", 12); pdf.drawString(20 * mm, y, title.upper()); y -= 2 * mm
        pdf.line(20 * mm, y, w - 20 * mm, y); y -= 6 * mm
        pdf.setFont("Helvetica", 10.5)

    def line(text, indent=0, bold=False):
        nonlocal y
        font = "Helvetica-Bold" if bold else "Helvetica"
        pdf.setFont(font, 10.5)
        for part in simpleSplit(text, font, 10.5, w - (40 + indent) * mm):  # wrap long lines
            pdf.drawString((20 + indent) * mm, y, part); y -= 5.5 * mm

    section("Profile"); line(about); y -= 3 * mm
    section("Experience")
    for title, org, start, end, bullets in roles:
        line(f"{title}  -  {org}", bold=True)
        line(f"{start} - {end or 'present'}", 4)
        for b in bullets:
            line("- " + b, 4)
        y -= 1.5 * mm
    y -= 1.5 * mm
    section("Education")
    for e in education:
        line(e)
    y -= 3 * mm
    section("Other")
    for x in extras:
        line("- " + x)
    y -= 3 * mm
    section("References"); line("Available on request")
    pdf.showPage(); pdf.save()


for i, (name, op, stage, about, org, yrs, qual, education, roles, extras) in enumerate(leaders):
    cid = f"C{201 + i}"
    parts = name.replace("Dr. ", "").split()
    first, last = parts[0].lower(), parts[-1].lower()
    fname = f"{cid}-{first}.pdf"
    c = {
        "id": cid, "openingId": op, "name": name,
        "email": f"{first}.{last}@mail.example",
        "phone": f"9{lr.randint(100000000, 999999999)}",
        "experienceYears": yrs, "currentSchool": org, "qualification": qual,
        "bEd": any("B.Ed" in e for e in education),
        "aboutMe": about, "transcript": "",
        "stage": stage, "appliedOn": f"2026-11-{lr.randint(15, 20):02d}", "source": lr.choice(["Website", "Referral", "Naukri"]),
        "cv": {"name": fname, "kind": "static", "path": f"samples/cv/{fname}"},
        "recording": None, "notes": [], "ai": {},
    }
    write_leader_cv(os.path.join(CVDIR, fname), name, c["email"], c["phone"], about, education, roles, extras)
    out.append(c)

# A sample Word (.docx) CV for testing "Add CVs" (fictional). Built with the standard library: a .docx is a zip of XML.
import zipfile
from xml.sax.saxutils import escape


def write_docx(path, paragraphs):
    body = "".join(f"<w:p><w:r><w:t xml:space=\"preserve\">{escape(t)}</w:t></w:r></w:p>" for t in paragraphs)
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in [
            ("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
             '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
            ("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
            ("word/document.xml", doc),
        ]:
            info = zipfile.ZipInfo(name, date_time=(2026, 12, 1, 0, 0, 0))  # fixed date so the file doesn't change on every run
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)


write_docx(os.path.join(CVDIR, "upload-5-pallavi.docx"), [
    "Pallavi Deshmukh", "pallavi.deshmukh@mail.example | +91 9123456780 | Nashik",
    "PROFILE", "English teacher with 7 years of experience in ICSE and HSC schools.",
    "EXPERIENCE",
    "English Teacher (Classes 8-10, ICSE) - Riverside Convent School, Nashik - 2021 to present",
    "  - Runs the school debate club; class average in ICSE English 84% (2025)",
    "English Teacher (Junior College, HSC) - Sharada Junior College, Nashik - 2016 to 2019",
    "Part-time Lecturer - Sharada Junior College, Nashik - 2015 to 2016",
    "EDUCATION", "M.A. English, Savitribai Phule Pune University (2014)", "B.Ed, Savitribai Phule Pune University (2015)",
    "M.A. English, Savitribai Phule Pune University (2013)",
    "CERTIFICATIONS", "CTET Paper II (2017)", "Google Certified Educator Level 1 (2022)",
    "SKILLS", "Google Classroom, Canva, lesson planning, parent communication",
])

files = {"school": school, "openings": openings, "staff": staff, "candidates": out}
for k, v in files.items():
    with open(os.path.join(DATA, f"{k}.js"), "w") as fh:
        fh.write("// Fake data - generated by scripts/generate_data.py. Do not put real data here.\n")
        fh.write(f"window.SCHOOL_DATA = window.SCHOOL_DATA || {{}};\nwindow.SCHOOL_DATA.{k} = ")
        json.dump(v, fh, indent=1, ensure_ascii=False)
        fh.write(";\n")
print("candidates", len(out), "cv files", len(os.listdir(CVDIR)))
