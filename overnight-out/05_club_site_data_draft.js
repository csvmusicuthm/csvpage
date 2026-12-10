export const SITE_DATA = {
  config: {
    storeUrl: "https://csv-store.pages.dev",
    intakeOpen: false, // Single source of truth for both EN & ZH
    applicationLink: "[TODO: Google Form or Instagram DM URL]",
    instagramHandle: "@[TODO]",
    instagramUrl: "[TODO: https://instagram.com/...]",
    email: "[TODO: club email]",
  },

  en: {
    home: {
      title: "UTHM CSV Music Club",
      subtitle: "A music club under UTHM Chinese Society",
      intro:
        "We promote campus music culture and bring together music-loving students at UTHM. Through concerts, instrument classes, and community events, we celebrate the power of music in student life.",
      mission:
        "To inspire students' passion for music and showcase their talents through meaningful, inclusive live experiences.",
    },
    about: {
      title: "About Us",
      clubName: "UTHM CSV Music Club",
      coreValues: [
        { letter: "C", title: "Cherish", zh: "珍爱" },
        { letter: "S", title: "Serendipity", zh: "机缘" },
        { letter: "V", title: "Valour", zh: "勇气" },
      ],
      intro:
        "A music club under UTHM Chinese Society dedicated to building campus music culture and uniting students who love music.",
      whatWeDo: [
        "Promote campus music culture and unite music-loving UTHM students",
        "Stage large-scale campus concerts, outdoor music festivals, and live band showcases",
        "Run instrument classes, music camps, freshmen welcome nights, and team-building outings",
      ],
      departments: [
        {
          id: "band",
          name: "Band / Music Team",
          description:
            "Live performances, concerts, campus showcases, and instrument classes.",
        },
        {
          id: "activity",
          name: "Activity Department",
          description:
            "Planning and running concerts, camps, orientation, and club events.",
        },
        {
          id: "multimedia",
          name: "Multimedia Department",
          description:
            "Event photography, posters, videos, and social media.",
        },
        {
          id: "committee",
          name: "Committee / Admin",
          description: "Club operations, coordination, and finance.",
        },
      ],
    },
    events: {
      title: "Events",
      featured: [
        {
          name: "Era Sound Music Festival",
          type: "Outdoor Night Festival",
          description:
            "A large-scale outdoor night music festival on campus featuring live bands and a packed audience.",
        },
        {
          name: "Concert 9.0 《韶华》",
          type: "Annual Campus Concert",
          description:
            "Our flagship campus concert showcasing live bands and student vocalists.",
        },
        {
          name: "CSV Billboard 4.0",
          type: "Live Stage Showcase",
          description:
            "A live stage showcase bringing student performers and campus audiences together.",
        },
        {
          name: "UTHM Music Season",
          type: "Campus Music Gathering",
          description:
            "A campus music gathering celebrating student talent and community spirit.",
        },
        {
          name: "1st Music Camp: Resonance",
          type: "Multi-Day Music Camp",
          description:
            "A multi-day camp for bonding, learning, and collaborating through music.",
        },
      ],
      regular: {
        title: "Regular Activities",
        items: [
          "Freshmen Welcome Meet",
          "Instrument Classes & Workshops",
          "Team Building Outings",
        ],
      },
    },
    store: {
      title: "Official Merchandise",
      blurb:
        "Official UTHM CSV Music Club merchandise, including Era Sound (《时光》) editions. Browse online and pay via DuitNow QR.",
      pickupNote: "UTHM campus pickup only.",
      cta: "Visit Official Store",
    },
    join: {
      title: "Join Us",
      openMessage:
        "Recruitment is now open! Pick a role below and submit your application.",
      closedMessage:
        "Recruitment is currently closed. Follow our Instagram for the next intake announcement.",
      openingInfo: "[TODO: Confirm usual intake period]",
      eligibility:
        "Open to all UTHM students who love music—beginners welcome.",
      roles: [
        "Vocals",
        "Guitar",
        "Bass",
        "Drums",
        "Keyboard",
        "Activity Crew",
        "Multimedia",
      ],
      faq: [
        {
          question: "Do I need to know how to play an instrument to join?",
          answer:
            "No prior experience required—we run instrument classes and also welcome students interested in event planning or multimedia.",
        },
        {
          question: "What kind of activities does CSV Music Club organize?",
          answer:
            "Flagship campus concerts (Concert 9.0《韶华》), outdoor festivals (Era Sound Music Festival), CSV Billboard, music camps (Resonance), instrument classes, and team-building outings.",
        },
        {
          question: "When does recruitment open?",
          answer: "[TODO: Add usual recruitment window]",
        },
      ],
    },
    footer: {
      location:
        "Universiti Tun Hussein Onn Malaysia (UTHM), Parit Raja, Batu Pahat, Johor",
    },
  },

  zh: {
    home: {
      title: "敦大心语轩音乐坊",
      subtitle: "敦华旗下社团之一",
      intro:
        "敦华旗下社团之一，致力于推动大学里的音乐文化，凝聚着热爱音乐的学子们。我们的使命是激发广大学生对音乐的兴趣，同时展现莘莘学子们惊人的音乐才华。加入我们，一起感受音乐的魅力吧！",
      mission:
        "激发广大学生对音乐的兴趣，展现莘莘学子的音乐才华，让现场音乐融入校园生活。",
    },
    about: {
      title: "关于我们",
      clubName: "敦大心语轩音乐坊",
      coreValues: [
        { letter: "C", title: "珍爱", en: "Cherish" },
        { letter: "S", title: "机缘", en: "Serendipity" },
        { letter: "V", title: "勇气", en: "Valour" },
      ],
      intro:
        "敦华旗下社团之一，致力于推动大学里的音乐文化，凝聚着热爱音乐的敦大学子。",
      whatWeDo: [
        "推动校园音乐文化，凝聚热爱音乐的敦大学子",
        "举办大型校园演唱会、户外音乐节及现场乐队演出",
        "开设乐器班、举办音乐营、新生见面会及团建活动",
      ],
      departments: [
        {
          id: "band",
          name: "乐团",
          description: "负责现场演出、校园演唱会、舞台表演及乐器教学。",
        },
        {
          id: "activity",
          name: "活动部",
          description: "负责演唱会、音乐营、迎新及各类社团活动的策划与执行。",
        },
        {
          id: "multimedia",
          name: "多媒体部",
          description: "负责活动摄影、视觉海报、影片制作及社交媒体运营。",
        },
        {
          id: "committee",
          name: "理事会",
          description: "负责社团日常运作、统筹协调与财务管理。",
        },
      ],
    },
    events: {
      title: "品牌与过往活动",
      featured: [
        {
          name: "时光音乐节",
          type: "户外夜间音乐节",
          description:
            "大型校园户外夜间音乐节，汇聚现场乐队演出与满场观众。",
        },
        {
          name: "Concert 9.0 《韶华》",
          type: "年度校园演唱会",
          description:
            "年度旗舰校园演唱会，展现学生乐队与歌手的现场实力。",
        },
        {
          name: "CSV Billboard 4.0",
          type: "现场舞台演出",
          description: "连接校园音乐表演者与观众的现场舞台活动。",
        },
        {
          name: "敦大音乐季",
          type: "校园音乐盛会",
          description: "凝聚校园音乐爱好者、展现学子才华的交流舞台。",
        },
        {
          name: "第一届音乐营《共鸣》",
          type: "多日音乐营",
          description: "结合音乐交流、学习与合作的多日营会体验。",
        },
      ],
      regular: {
        title: "常规活动",
        items: ["新生见面会", "乐器班与工作坊", "团建与社团出游"],
      },
    },
    store: {
      title: "官方周边",
      blurb:
        "敦大心语轩音乐坊官方周边商品，包含《时光》系列限定款式。支持线上浏览与 DuitNow 二维码支付。",
      pickupNote: "仅限敦大校内自取。",
      cta: "前往官方商城",
    },
    join: {
      title: "加入我们",
      openMessage: "新一批招新现已开放！欢迎选择你的方向并提交报名表。",
      closedMessage: "目前暂未开放招新，请关注我们的 Instagram 获取最新招新消息。",
      openingInfo: "[TODO: 确认常规招新时间]",
      eligibility: "欢迎所有热爱音乐的 UTHM 在校生加入——零基础同样欢迎。",
      roles: ["主唱", "吉他", "贝斯", "爵士鼓", "键盘", "活动部", "多媒体部"],
      faq: [
        {
          question: "不会乐器也可以加入吗？",
          answer:
            "完全可以！我们设有乐器班，同时也欢迎对活动策划或多媒体制作有兴趣的同学加入。",
        },
        {
          question: "心语轩音乐坊主要举办哪些活动？",
          answer:
            "包括年度校园演唱会（Concert 9.0《韶华》）、户外音乐节（时光音乐节）、CSV Billboard、音乐营《共鸣》、乐器班及团建活动。",
        },
        {
          question: "招新通常什么时候开放？",
          answer: "[TODO: 填写常规招新时间]",
        },
      ],
    },
    footer: {
      location: "马来西亚敦胡先翁大学（UTHM），柔佛峇株巴辖巴力拉惹",
    },
  },
};