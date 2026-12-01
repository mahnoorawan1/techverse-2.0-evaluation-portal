-- Official TechVerse 2.0 academic categories and project titles.
-- IDs are deterministic; rerunning this migration updates only the source-owned
-- category/project names and relationships. No PUBG, accounts, members, rubrics,
-- credentials, judge assignments, scores, or evaluation rows are seeded here.
-- Run as SET ROLE techverse_owner after 003_evaluation_workflow.sql.
BEGIN;

INSERT INTO public.categories (category_id, category_key, display_name)
VALUES
    ('f39b57ce-4f56-5acd-99d8-348231caf1a5', 'hardware-innovation', 'Hardware Innovation'),
    ('9a382c13-ad0a-5f28-88cd-d9c8b2531634', 'final-year-design-project', 'Final Year Design Project'),
    ('9e05ac93-0c25-5763-b05c-e8d60c5110fc', 'software-development', 'Software Development'),
    ('d907b8b3-1bbe-5aa4-93d9-c3d194f98e38', 'poster-design-competition', 'Poster Design Competition')
ON CONFLICT (category_key) DO UPDATE SET display_name = EXCLUDED.display_name;

WITH source_projects (project_id, category_key, project_name) AS (
    VALUES
    ('eee0147f-2315-5541-80e4-9c2fabce0ed4'::uuid, 'final-year-design-project', 'Sentinel IQ: An Event-Centric, Multi-Model Intelligence and Situational Awareness'),
    ('6e00eb33-e914-5ab0-8104-1d67be306ff8'::uuid, 'final-year-design-project', 'AI-Based Multi-model Deepfake Detection for image and videos using visual Physiological Signals'),
    ('b703921c-e386-5081-b330-76cab60378ba'::uuid, 'final-year-design-project', 'Aero Turn (AI-Powered OTP System)'),
    ('6da768e1-4f0c-583c-b337-c3ce102afac4'::uuid, 'final-year-design-project', 'MakD Business System: A Modular, Auditable Enterprise Resource Planning Platform for Small and Medium Enterprises'),
    ('6f10cccc-eff3-5d06-91ff-609b6aeaa505'::uuid, 'final-year-design-project', 'Eco Pulse: A Satellite-Based Environmental Intelligence Platform for Urban Thermal, Land-Suitability, and Air-Quality Analysis in Karachi'),
    ('83837a78-2fdb-5c65-a2a3-04e6fdffd97e'::uuid, 'final-year-design-project', 'Safe Vision: Real-Time PPE Compliance Monitoring System Using Computer Vision'),
    ('0c442ed9-551a-5fbc-91ea-3c89e25379e6'::uuid, 'final-year-design-project', 'Hardware-Attested Out of Based Network Tap & Intrusion Detection Appliance'),
    ('6bc7ffa7-2d0d-5ab3-b266-9fd711b4d9dc'::uuid, 'final-year-design-project', 'TwinLab: A Non-Invasive, Digital-Twin Based Predictive Platform for Industrial and SME Machinery'),
    ('260be004-e30e-5039-8278-a8030447b3ad'::uuid, 'final-year-design-project', 'Scholar Sphere: An Multi-Model AI-Driven Intelligent Educational Opportunity Orchestration and Peer-Mentorship Ecosystem'),
    ('6d75d162-a6a6-5b99-a03e-feb1f6e8880c'::uuid, 'final-year-design-project', 'Medora AI-Powered Portable Diagnostic Device for Rural Healthcare with Smart & Advanced Stethoscope, IoT Vitals, and Cloud-Connected Telemedicine'),
    ('fe3587ec-23b4-5efb-8dcb-5d8cb5aef041'::uuid, 'final-year-design-project', 'A Smart Sports Court Marketplace for Pakistan'),

    ('eba0de49-bda8-519c-a991-fa5e33477535'::uuid, 'software-development', 'PUKAR: Karachi Emergency Response System'),
    ('d19631df-4eb2-526f-904d-0d5f1e8fae48'::uuid, 'software-development', 'Air Gesture'),
    ('18ddf678-e5b1-5f96-a36f-5616415f4bea'::uuid, 'software-development', 'Talk to text'),
    ('67382c7e-9693-546d-af12-25673d8d581f'::uuid, 'software-development', 'Human Capital Management [HCM lite]'),
    ('f0712f79-0a84-55f9-833d-0be9059ee99c'::uuid, 'software-development', 'AI-Powered Smart Warehouse Automation System'),
    ('437edb92-8b7c-5272-822f-6b6fc75c858d'::uuid, 'software-development', 'AI-Powered Vision Analytics for Real-Time Football Detection & People Counting'),
    ('0b606f2b-516a-58bd-a4c1-d1d986fde999'::uuid, 'software-development', 'AI University Assistant'),
    ('350c1c19-1485-59a1-87b8-c49374febeed'::uuid, 'software-development', 'AI based Verification System'),
    ('7a24e156-94a1-5525-9bf3-f41f4f20f563'::uuid, 'software-development', 'Smart University Parking Management System'),
    ('f4c0554f-9863-5f56-9af6-c460a2ddb2ac'::uuid, 'software-development', 'Good Trade Coupon & Deals Web Platform'),

    ('2424be8a-8e81-59a8-b54a-bad98126ed8b'::uuid, 'hardware-innovation', 'Smart Dustbin'),
    ('34da5a85-aa38-5299-aa4c-6d9fcd4c5ccf'::uuid, 'hardware-innovation', 'Line Following Robot'),
    ('f3b2630f-2224-54f3-8c67-68dbd4a76656'::uuid, 'hardware-innovation', 'Hand Gesture Controlled Robot Car'),
    ('0c45c40a-0278-5e0f-a67e-71cb50cdd4aa'::uuid, 'hardware-innovation', 'Smart Patient Health Monitoring System And Medical Pill Reminder'),
    ('483b54c3-65b6-590d-b99b-663b8de503ae'::uuid, 'hardware-innovation', 'Smart Electrical Load Management and protection system'),
    ('c564526d-316c-5eff-bf1d-5b8755d67bd5'::uuid, 'hardware-innovation', 'Home Automation'),
    ('84a34506-ab6e-57d5-912c-423039c121d8'::uuid, 'hardware-innovation', 'Solar Tracking Device'),
    ('80ea1f58-f6ff-568d-996b-a9333f40ef39'::uuid, 'hardware-innovation', 'Obstacle Avoiding Robot'),
    ('d406d6a6-0a9d-5f27-965f-1e4d4b44295b'::uuid, 'hardware-innovation', 'Vehicle Speed Detector'),
    ('b86ab685-025c-59e0-a883-56001d27aca4'::uuid, 'hardware-innovation', 'Smart Water Quality Monitoring System (H2Know)'),
    ('96cc5186-749d-5657-b75c-b77925836dd6'::uuid, 'hardware-innovation', 'Security Surveillance Robotic Car'),

    ('60303390-01a0-5c9e-b328-8fcf5840228d'::uuid, 'poster-design-competition', 'AI for Climate Action'),
    ('f717d378-3623-5ca6-9786-258799d61666'::uuid, 'poster-design-competition', 'Green Computing & Sustainable AI'),
    ('b478c584-7590-5b97-a373-7789483ea821'::uuid, 'poster-design-competition', 'The Post-Quantum Security Paradigm'),
    ('66ab3957-3709-5cb5-9116-63fdce554a67'::uuid, 'poster-design-competition', U&'Pakistan\2019s Economy & ICT Industry'),
    ('f2d8a079-0c24-58c7-b4b0-bd9d30039ac7'::uuid, 'poster-design-competition', 'Is Pakistan Prepared for the Quantum Era?'),
    ('d4d1a8e0-3c57-5aff-8114-97e4e6a931d4'::uuid, 'poster-design-competition', 'Human Brain vs AI'),
    ('b946210f-5c6f-5c9f-a0f2-7c4421033d70'::uuid, 'poster-design-competition', U&'AI\2019s Hidden Thirst: The Water Cost of the Digital Revolution'),
    ('1ea5ab47-b3e7-5721-b7a3-ffe60e6d69ff'::uuid, 'poster-design-competition', 'Fortifying the Digital Frontier'),
    ('788380e2-e99e-5ccd-8ed1-b2e58a61d2dd'::uuid, 'poster-design-competition', 'Cybersecurity & Digital Privacy'),
    ('c0ff53d5-8736-590e-9e2a-83178af8015f'::uuid, 'poster-design-competition', 'Cyber-Attacks'),
    ('59e5855a-171c-5c4f-b88a-35eaa07e1019'::uuid, 'poster-design-competition', 'Real Time AI Surveillance'),
    ('6e3e9a5c-ccc1-5fb2-a06e-0b8454d2a510'::uuid, 'poster-design-competition', 'Inside the Web Browser')
)
INSERT INTO public.projects (project_id, category_id, project_name)
SELECT s.project_id, c.category_id, s.project_name
  FROM source_projects s JOIN public.categories c ON c.category_key=s.category_key
ON CONFLICT (project_id) DO UPDATE
    SET category_id=EXCLUDED.category_id,
        project_name=EXCLUDED.project_name,
        updated_at=CURRENT_TIMESTAMP;

DO $$
DECLARE v_categories INTEGER; v_projects INTEGER; v_hardware INTEGER; v_fydp INTEGER; v_software INTEGER; v_poster INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_categories FROM public.categories;
    SELECT COUNT(*) INTO v_projects FROM public.projects;
    SELECT COUNT(*) INTO v_hardware FROM public.projects p JOIN public.categories c USING(category_id) WHERE c.category_key='hardware-innovation' AND p.project_id IN ('2424be8a-8e81-59a8-b54a-bad98126ed8b','34da5a85-aa38-5299-aa4c-6d9fcd4c5ccf','f3b2630f-2224-54f3-8c67-68dbd4a76656','0c45c40a-0278-5e0f-a67e-71cb50cdd4aa','483b54c3-65b6-590d-b99b-663b8de503ae','c564526d-316c-5eff-bf1d-5b8755d67bd5','84a34506-ab6e-57d5-912c-423039c121d8','80ea1f58-f6ff-568d-996b-a9333f40ef39','d406d6a6-0a9d-5f27-965f-1e4d4b44295b','b86ab685-025c-59e0-a883-56001d27aca4','96cc5186-749d-5657-b75c-b77925836dd6');
    SELECT COUNT(*) INTO v_fydp FROM public.projects p JOIN public.categories c USING(category_id) WHERE c.category_key='final-year-design-project' AND p.project_id IN ('eee0147f-2315-5541-80e4-9c2fabce0ed4','6e00eb33-e914-5ab0-8104-1d67be306ff8','b703921c-e386-5081-b330-76cab60378ba','6da768e1-4f0c-583c-b337-c3ce102afac4','6f10cccc-eff3-5d06-91ff-609b6aeaa505','83837a78-2fdb-5c65-a2a3-04e6fdffd97e','0c442ed9-551a-5fbc-91ea-3c89e25379e6','6bc7ffa7-2d0d-5ab3-b266-9fd711b4d9dc','260be004-e30e-5039-8278-a8030447b3ad','6d75d162-a6a6-5b99-a03e-feb1f6e8880c','fe3587ec-23b4-5efb-8dcb-5d8cb5aef041');
    SELECT COUNT(*) INTO v_software FROM public.projects p JOIN public.categories c USING(category_id) WHERE c.category_key='software-development' AND p.project_id IN ('eba0de49-bda8-519c-a991-fa5e33477535','d19631df-4eb2-526f-904d-0d5f1e8fae48','18ddf678-e5b1-5f96-a36f-5616415f4bea','67382c7e-9693-546d-af12-25673d8d581f','f0712f79-0a84-55f9-833d-0be9059ee99c','437edb92-8b7c-5272-822f-6b6fc75c858d','0b606f2b-516a-58bd-a4c1-d1d986fde999','350c1c19-1485-59a1-87b8-c49374febeed','7a24e156-94a1-5525-9bf3-f41f4f20f563','f4c0554f-9863-5f56-9af6-c460a2ddb2ac');
    SELECT COUNT(*) INTO v_poster FROM public.projects p JOIN public.categories c USING(category_id) WHERE c.category_key='poster-design-competition' AND p.project_id IN ('60303390-01a0-5c9e-b328-8fcf5840228d','f717d378-3623-5ca6-9786-258799d61666','b478c584-7590-5b97-a373-7789483ea821','66ab3957-3709-5cb5-9116-63fdce554a67','f2d8a079-0c24-58c7-b4b0-bd9d30039ac7','d4d1a8e0-3c57-5aff-8114-97e4e6a931d4','b946210f-5c6f-5c9f-a0f2-7c4421033d70','1ea5ab47-b3e7-5721-b7a3-ffe60e6d69ff','788380e2-e99e-5ccd-8ed1-b2e58a61d2dd','c0ff53d5-8736-590e-9e2a-83178af8015f','59e5855a-171c-5c4f-b88a-35eaa07e1019','6e3e9a5c-ccc1-5fb2-a06e-0b8454d2a510');
    IF v_categories<>4 OR v_projects<>44 OR v_hardware<>11 OR v_fydp<>11 OR v_software<>10 OR v_poster<>12 THEN
        RAISE EXCEPTION 'TechVerse catalogue verification failed: categories %, projects %, Hardware %, FYDP %, Software %, Poster %', v_categories,v_projects,v_hardware,v_fydp,v_software,v_poster;
    END IF;
END;
$$;

COMMIT;
