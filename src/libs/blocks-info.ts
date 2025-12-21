// TODO: 完善其他积木信息

export default [
  {
    category: "motion",
    blocks: [
      {
        id: "MOTION_MOVESTEPS",
        description: "向当前方向移动指定数量的步数。",
        parameters: [
          {
            name: "STEPS",
            type: "number",
            description: "移动的步数。",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "移动 %1 步",
        },
        shape: "statement",
      },
      {
        id: "MOTION_TURNRIGHT",
        description: "向右（顺时针）旋转指定角度。",
        parameters: [
          {
            name: "DEGREES",
            type: "number",
            description: "旋转的角度。",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "右转 %1 度",
        },
        shape: "statement",
      },
      {
        id: "MOTION_TURNLEFT",
        description: "向左（逆时针）旋转指定角度。",
        parameters: [
          {
            name: "DEGREES",
            type: "number",
            description: "旋转的角度。",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "左转 %1 度",
        },
        shape: "statement",
      },
      {
        id: "MOTION_POINTINDIRECTION",
        description: "将角色指向指定的方向。",
        parameters: [
          {
            name: "DIRECTION",
            type: "number",
            description:
              "目标方向（度），0 为向上，90 为向右，180 为向下，-90（或270） 为向左",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "面向 %1 方向",
        },
        shape: "statement",
      },
      {
        id: "MOTION_POINTTOWARDS",
        description: "将角色指向指定的对象或鼠标指针。",
        parameters: [
          {
            name: "TOWARDS",
            type: "nested_dropdown",
            description: "指向的目标",
            options: [
              {
                id: "MOTION_POINTTOWARDS_POINTER",
                description: "鼠标指针",
                messages: {
                  zh_cn: "鼠标指针",
                },
              },
              {
                id: "SPRITE",
                description: "另一个角色（根据项目中实际角色名称填写）",
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "面向 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_GOTOXY",
        description: "将角色瞬间移动到指定的坐标位置。",
        parameters: [
          {
            name: "X",
            type: "number",
            description: "目标 X 坐标",
            placeholder: "%1",
          },
          {
            name: "Y",
            type: "number",
            description: "目标 Y 坐标",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "移到 x: %1 y: %2",
        },
        shape: "statement",
      },
      {
        id: "MOTION_GOTO",
        description: "将角色瞬间移动到指定的位置。",
        parameters: [
          {
            name: "TO",
            type: "nested_dropdown",
            description: "目标位置",
            options: [
              {
                id: "MOTION_GOTO_POINTER",
                description: "鼠标指针",
                messages: {
                  zh_cn: "鼠标指针",
                },
              },
              {
                id: "MOTION_GOTO_RANDOM",
                description: "随机位置",
                messages: {
                  zh_cn: "随机位置",
                },
              },
              {
                id: "SPRITE",
                description: "另一个角色（根据项目中实际角色名称填写）",
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "移到 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_GLIDESECSTOXY",
        description: "在指定时间内匀速滑行到指定的坐标位置（阻塞性）。",
        parameters: [
          {
            name: "SECS",
            type: "number",
            description: "滑行所需的时间（秒）",
            placeholder: "%1",
          },
          {
            name: "X",
            type: "number",
            description: "目标 X 坐标",
            placeholder: "%2",
          },
          {
            name: "Y",
            type: "number",
            description: "目标 Y 坐标",
            placeholder: "%3",
          },
        ],
        messages: {
          zh_cn: "在 %1 秒内滑行到 x: %2 y: %3",
        },
        shape: "statement",
      },
      {
        id: "MOTION_GLIDETO",
        description: "在指定时间内匀速滑行到指定的位置（阻塞性）。",
        parameters: [
          {
            name: "SECS",
            type: "number",
            description: "滑行所需的时间（秒）",
            placeholder: "%1",
          },
          {
            name: "TO",
            type: "nested_dropdown",
            description: "目标位置",
            options: [
              {
                id: "MOTION_GLIDETO_POINTER",
                description: "鼠标指针",
                messages: {
                  zh_cn: "鼠标指针",
                },
              },
              {
                id: "MOTION_GLIDETO_RANDOM",
                description: "随机位置",
                messages: {
                  zh_cn: "随机位置",
                },
              },
              {
                id: "SPRITE",
                description: "另一个角色（根据项目中实际角色名称填写）",
              },
            ],
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "在 %1 秒内滑行到 %2",
        },
        shape: "statement",
      },
      {
        id: "MOTION_CHANGEXBY",
        description: "将角色的 X 坐标增加指定值。",
        parameters: [
          {
            name: "DX",
            type: "number",
            description: "X 坐标的增量",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将x坐标增加 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_SETX",
        description: "将角色的 X 坐标设置为指定值。",
        parameters: [
          {
            name: "X",
            type: "number",
            description: "目标 X 坐标",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将x坐标设为 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_CHANGEYBY",
        description: "将角色的 Y 坐标增加指定值。",
        parameters: [
          {
            name: "DY",
            type: "number",
            description: "Y 坐标的增量",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将y坐标增加 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_SETY",
        description: "将角色的 Y 坐标设置为指定值。",
        parameters: [
          {
            name: "Y",
            type: "number",
            description: "目标 Y 坐标",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将y坐标设为 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_IFONEDGEBOUNCE",
        description: "如果角色触碰到舞台边缘，则反弹。",
        parameters: [],
        messages: {
          zh_cn: "碰到边缘就反弹",
        },
        shape: "statement",
      },
      {
        id: "MOTION_SETROTATIONSTYLE",
        description: "设置角色的旋转样式。",
        parameters: [
          {
            name: "STYLE",
            type: "dropdown",
            description: "旋转样式",
            options: [
              {
                id: "MOTION_SETROTATIONSTYLE_LEFTRIGHT",
                description:
                  "当角色方向为 0~180 度时，保持造型不变；当方向为 -1~-179 度时，水平翻转造型。",
                messages: {
                  zh_cn: "左右翻转",
                },
              },
              {
                id: "MOTION_SETROTATIONSTYLE_DONTROTATE",
                description: "不旋转和翻转角色造型。",
                messages: {
                  zh_cn: "不可旋转",
                },
              },
              {
                id: "MOTION_SETROTATIONSTYLE_ALLAROUND",
                description: "角色根据方向自由旋转。",
                messages: {
                  zh_cn: "任意旋转",
                },
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将旋转方式设为 %1",
        },
        shape: "statement",
      },
      {
        id: "MOTION_XPOSITION",
        description: "获取角色的当前 X 坐标。",
        parameters: [],
        shape: "reporter",
      },
      {
        id: "MOTION_YPOSITION",
        description: "获取角色的当前 Y 坐标。",
        parameters: [],
        shape: "reporter",
      },
      {
        id: "MOTION_DIRECTION",
        description: "获取角色的当前方向。",
        parameters: [],
        shape: "reporter",
      },
    ],
  },
  {
    category: "looks",
    blocks: [
      {
        id: "LOOKS_SAYFORSECS",
        description: "显示说话气泡，持续指定秒数后消失（阻塞性）。",
        parameters: [
          {
            name: "MESSAGE",
            type: "string",
            description: "要显示的内容",
            placeholder: "%1",
          },
          {
            name: "SECS",
            type: "number",
            description: "显示时间（秒）",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "说 %1 %2 秒",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SAY",
        description: "显示说话气泡（不自动消失）。",
        parameters: [
          {
            name: "MESSAGE",
            type: "string",
            description: "要显示的内容",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "说 %1",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_THINKFORSECS",
        description: "显示思考气泡，持续指定秒数后消失（阻塞性）。",
        parameters: [
          {
            name: "MESSAGE",
            type: "string",
            description: "要显示的内容",
            placeholder: "%1",
          },
          {
            name: "SECS",
            type: "number",
            description: "显示时间（秒）",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "思考 %1 %2 秒",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_THINK",
        description: "显示思考气泡（不自动消失）。",
        parameters: [
          {
            name: "MESSAGE",
            type: "string",
            description: "要显示的内容",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "思考 %1",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SHOW",
        description: "显示角色。",
        parameters: [],
        messages: {
          zh_cn: "显示",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_HIDE",
        description: "隐藏角色。",
        parameters: [],
        messages: {
          zh_cn: "隐藏",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SWITCHCOSTUMETO",
        description: "切换到指定的造型。",
        parameters: [
          {
            name: "COSTUME",
            type: "nested_dropdown",
            description:
              "目标造型【如果嵌套块返回值为数字且无歧义，则表示造型编号（从 1 开始，超出范围会循环。小于 1 则从最后一个造型开始）。如有歧义，则按嵌套块的返回类型判断，e.g. switch costume to (round (5)) 表示第 5 个造型，而 switch costume to (join (5) ()) 表示名称为 5 的造型。如为 previous costume 则切换到上一个造型。如都不匹配，则为最后一个造型】",
            options: [
              {
                id: "COSTUME",
                description: "具体造型（根据项目中实际造型名称填写）",
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "换成 %1 造型",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_NEXTCOSTUME",
        description: "切换到下一个造型。",
        parameters: [],
        messages: {
          zh_cn: "下一个造型",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_NEXTBACKDROP_BLOCK",
        description: "切换到下一个背景。",
        parameters: [],
        messages: {
          zh_cn: "下一个背景",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SWITCHBACKDROPTO",
        description: "切换舞台背景到指定的背景。",
        parameters: [
          {
            name: "BACKDROP",
            type: "nested_dropdown",
            description: "目标背景",
            options: [
              {
                id: "LOOKS_NEXTBACKDROP",
                description: "下一个背景",
                messages: {
                  zh_cn: "下一个背景",
                },
              },
              {
                id: "LOOKS_PREVIOUSBACKDROP",
                description: "上一个背景",
                messages: {
                  zh_cn: "上一个背景",
                },
              },
              {
                id: "LOOKS_RANDOMBACKDROP",
                description: "随机背景",
                messages: {
                  zh_cn: "随机背景",
                },
              },
              {
                id: "BACKDROP",
                description: "具体背景（根据项目中实际背景名称填写）",
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "换成 %1 背景",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SWITCHBACKDROPTOANDWAIT",
        description:
          "切换舞台背景到指定的背景，并等待切换完成（仅舞台可用，阻塞性）。",
        parameters: [
          {
            name: "BACKDROP",
            type: "nested_dropdown",
            description: "目标背景",
            options: [
              {
                id: "LOOKS_NEXTBACKDROP",
                description: "下一个背景",
                messages: {
                  zh_cn: "下一个背景",
                },
              },
              {
                id: "LOOKS_PREVIOUSBACKDROP",
                description: "上一个背景",
                messages: {
                  zh_cn: "上一个背景",
                },
              },
              {
                id: "LOOKS_RANDOMBACKDROP",
                description: "随机背景",
                messages: {
                  zh_cn: "随机背景",
                },
              },
              {
                id: "BACKDROP",
                description: "具体背景（根据项目中实际背景名称填写）",
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "换成 %1 背景并等待",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_CHANGEEFFECTBY",
        description: "将指定的图形效果增加指定值。",
        parameters: [
          {
            name: "EFFECT",
            type: "dropdown",
            description: "图形效果",
            options: [
              {
                id: "LOOKS_EFFECT_COLOR",
                description: "色相。范围 0~200（超出范围会循环）",
                messages: {
                  zh_cn: "颜色",
                },
              },
              {
                id: "LOOKS_EFFECT_FISHEYE",
                description: "鱼眼效果。范围几乎不限，正值凸出，负值凹进",
                messages: {
                  zh_cn: "鱼眼",
                },
              },
              {
                id: "LOOKS_EFFECT_WHIRL",
                description:
                  "漩涡效果。范围几乎不限，正值逆时针旋转，负值顺时针旋转",
                messages: {
                  zh_cn: "漩涡",
                },
              },
              {
                id: "LOOKS_EFFECT_PIXELATE",
                description:
                  "像素化（复古像素风格、打马赛克）效果。范围几乎不限，绝对值越大像素越大，即越模糊",
                messages: {
                  zh_cn: "像素化",
                },
              },
              {
                id: "LOOKS_EFFECT_MOSAIC",
                description:
                  "马赛克效果，将造型分成多个更小的自身拷贝，并将这些小拷贝排列成马赛克图案，形成一种重复拼贴的视觉。取绝对值，最大值可能为 5105，当值小于 5 时无效果，为 5 时呈现 2x2，之后每增加 10，马赛克尺寸增加 1（例如，15 为 3x3，25 为 4x4，依此类推）",
                messages: {
                  zh_cn: "马赛克",
                },
              },
              {
                id: "LOOKS_EFFECT_BRIGHTNESS",
                description:
                  "亮度效果。范围 -100~100，正值变亮，负值变暗，100 为全白，-100 为全黑",
                messages: {
                  zh_cn: "亮度",
                },
              },
              {
                id: "LOOKS_EFFECT_GHOST",
                description:
                  "透明度效果。范围 0~100，0 为不透明，100 为完全透明（即不可见，但仍可被点击、碰撞）",
                messages: {
                  zh_cn: "虚像",
                },
              },
            ],
            placeholder: "%1",
          },
          {
            name: "CHANGE",
            type: "number",
            description: "变化量",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "将 %1 特效增加 %2",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SETEFFECTTO",
        description: "将指定的图形效果设置为指定值。",
        parameters: [
          {
            name: "EFFECT",
            type: "dropdown",
            description: "图形效果",
            options: [
              {
                id: "LOOKS_EFFECT_COLOR",
                description: "色相。范围 0~200（超出范围会循环）",
                messages: {
                  zh_cn: "颜色",
                },
              },
              {
                id: "LOOKS_EFFECT_FISHEYE",
                description: "鱼眼效果。范围几乎不限，正值凸出，负值凹进",
                messages: {
                  zh_cn: "鱼眼",
                },
              },
              {
                id: "LOOKS_EFFECT_WHIRL",
                description:
                  "漩涡效果。范围几乎不限，正值逆时针旋转，负值顺时针旋转",
                messages: {
                  zh_cn: "漩涡",
                },
              },
              {
                id: "LOOKS_EFFECT_PIXELATE",
                description:
                  "像素化（复古像素风格、打马赛克）效果。范围几乎不限，绝对值越大像素越大，即越模糊",
                messages: {
                  zh_cn: "像素化",
                },
              },
              {
                id: "LOOKS_EFFECT_MOSAIC",
                description:
                  "马赛克效果，将造型分成多个更小的自身拷贝，并将这些小拷贝排列成马赛克图案，形成一种重复拼贴的视觉。取绝对值，最大值可能为 5105，当值小于 5 时无效果，为 5 时呈现 2x2，之后每增加 10，马赛克尺寸增加 1（例如，15 为 3x3，25 为 4x4，依此类推）",
                messages: {
                  zh_cn: "马赛克",
                },
              },
              {
                id: "LOOKS_EFFECT_BRIGHTNESS",
                description:
                  "亮度效果。范围 -100~100，正值变亮，负值变暗，100 为全白，-100 为全黑",
                messages: {
                  zh_cn: "亮度",
                },
              },
              {
                id: "LOOKS_EFFECT_GHOST",
                description:
                  "透明度效果。范围 0~100，0 为不透明，100 为完全透明（即不可见，但仍可被点击、碰撞）",
                messages: {
                  zh_cn: "虚像",
                },
              },
            ],
            placeholder: "%1",
          },
          {
            name: "VALUE",
            type: "number",
            description: "效果值",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "将 %1 特效设定为 %2",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_CLEARGRAPHICEFFECTS",
        description: "清除所有图形效果。",
        parameters: [],
        messages: {
          zh_cn: "清除图形特效",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_CHANGESIZEBY",
        description:
          "将角色大小增加指定百分比（是直接加减百分比，不是倍数。当达到限制时大小将会设为限制值）。",
        parameters: [
          {
            name: "CHANGE",
            type: "number",
            description: "大小的增量（%）",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将大小增加 %1",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_SETSIZETO",
        description:
          "将角色大小设置为指定百分比（相对于造型原始大小。当达到限制时大小将会设为限制值）。",
        parameters: [
          {
            name: "SIZE",
            type: "number",
            description: "目标大小（%）",
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "将大小设为 %1",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_GOTOFRONTBACK",
        description: "将角色移到最上或最下图层。",
        parameters: [
          {
            name: "FRONT_BACK",
            type: "dropdown",
            description: "前或后",
            options: [
              {
                id: "LOOKS_GOTOFRONTBACK_FRONT",
                description: "顶层",
                messages: {
                  zh_cn: "前面",
                },
              },
              {
                id: "LOOKS_GOTOFRONTBACK_BACK",
                description: "底层",
                messages: {
                  zh_cn: "后面",
                },
              },
            ],
            placeholder: "%1",
          },
        ],
        messages: {
          zh_cn: "移到最 %1",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_GOFORWARDBACKWARDLAYERS",
        description: "将角色向上或向下移动指定图层数。",
        parameters: [
          {
            name: "FORWARD_BACKWARD",
            type: "dropdown",
            description: "向上或向下",
            options: [
              {
                id: "LOOKS_GOFORWARDBACKWARDLAYERS_FORWARD",
                description: "向上",
                messages: {
                  zh_cn: "前移",
                },
              },
              {
                id: "LOOKS_GOFORWARDBACKWARDLAYERS_BACKWARD",
                description: "向下",
                messages: {
                  zh_cn: "后移",
                },
              },
            ],
            placeholder: "%1",
          },
          {
            name: "NUM",
            type: "integer_number",
            description:
              "图层数。整数，正数向 FORWARD_BACKWARD 方向移动，负数则反向移动",
            placeholder: "%2",
          },
        ],
        messages: {
          zh_cn: "%1 %2 层",
        },
        shape: "statement",
      },
      {
        id: "LOOKS_COSTUMENUMBERNAME",
        description: "获取当前造型的编号或名称。",
        parameters: [
          {
            name: "NUMBER_NAME",
            type: "dropdown",
            description: "编号或名称",
            options: [
              {
                id: "LOOKS_NUMBERNAME_NUMBER",
                description: "编号（从 1 开始）",
                messages: {
                  zh_cn: "编号",
                },
              },
              {
                id: "LOOKS_NUMBERNAME_NAME",
                description: "名称",
                messages: {
                  zh_cn: "名称",
                },
              },
            ],
            placeholder: "%1",
          },
        ],
        shape: "reporter",
        messages: {
          zh_cn: "造型 %1",
        },
      },
      {
        id: "LOOKS_BACKDROPNUMBERNAME",
        description: "获取当前背景的编号或名称。",
        parameters: [
          {
            name: "NUMBER_NAME",
            type: "dropdown",
            description: "编号或名称",
            options: [
              {
                id: "LOOKS_NUMBERNAME_NUMBER",
                description: "编号（从 1 开始）",
                messages: {
                  zh_cn: "编号",
                },
              },
              {
                id: "LOOKS_NUMBERNAME_NAME",
                description: "名称",
                messages: {
                  zh_cn: "名称",
                },
              },
            ],
            placeholder: "%1",
          },
        ],
        shape: "reporter",
        messages: {
          zh_cn: "背景 %1",
        },
      },
      {
        id: "LOOKS_SIZE",
        description: "获取角色的当前大小（%）。",
        parameters: [],
        shape: "reporter",
      },
    ],
  },
];
