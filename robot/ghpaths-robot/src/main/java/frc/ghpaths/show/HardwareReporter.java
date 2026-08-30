package frc.ghpaths.show;

import edu.wpi.first.networktables.NetworkTableInstance;
import edu.wpi.first.networktables.StringPublisher;
import frc.ghpaths.Constants;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * 硬件画像上报（报告 §10.15 / ADR-0016）。
 * 启动时读系统标识发布到 NT topic <team>/hardware（一次,不重复）：
 *  - rioModel：读 device-tree compatible/model 区分 roboRIO 1.0 与 2.0;
 *  - rioImage：读 /etc/natinst/share/scs_image_info.txt 或镜像版本文件。
 * radioModel 由演控端档案录入（§10.15 三层设计第 2 层）——机器人侧不探测。
 */
public final class HardwareReporter {
    private HardwareReporter() {}

    public static void publish() {
        NetworkTableInstance nt = NetworkTableInstance.getDefault();
        StringPublisher pub = nt.getStringTopic(Constants.hardwareTopic()).publish();

        String rioModel = detectRioModel();
        String rioImage = detectRioImage();
        // radioModel 不在此填——演控端机器人档案录入（§10.15 第 2 层）
        String json = String.format(
            "{\"rioModel\":\"%s\",\"rioImage\":\"%s\"}", rioModel, rioImage);
        pub.set(json);
        System.out.println("[ghpaths] hardware: " + json);
    }

    /**
     * roboRIO 1.0 vs 2.0——多源探测（2026-08-29 修:单一 device-tree 源在真机上返回 unknown）。
     * 判别优先级:
     *  ① os.arch:1.x = Zynq7020(32 位 arm),2.x = LX2160A(64 位 aarch64)——与镜像文件系统无关,最可靠;
     *  ② /proc/device-tree/model(人类可读型号串,如 "NI roboRIO 2.0");
     *  ③ /proc/device-tree/compatible(ni,roborio-2.0 / lx2160);
     *  ④ /etc/natinst/share/scs_image_info.txt 存在(2.x 特有文件系统布局)。
     */
    private static String detectRioModel() {
        String arch = System.getProperty("os.arch", "");
        if (arch.contains("aarch64") || arch.contains("arm64")) {
            return "roboRIO 2.0";
        }
        if (arch.equals("arm")) {
            return "roboRIO 1.0";
        }
        String model = readFile("/proc/device-tree/model");
        if (model != null) {
            if (model.contains("2.0")) return "roboRIO 2.0";
            if (model.toLowerCase().contains("roborio")) return "roboRIO 1.0";
        }
        String compatible = readFile("/proc/device-tree/compatible");
        if (compatible != null) {
            if (compatible.contains("roborio-2") || compatible.contains("lx2160")) {
                return "roboRIO 2.0";
            }
            if (compatible.contains("roborio")) {
                return "roboRIO 1.0";
            }
        }
        if (new File("/etc/natinst/share/scs_image_info.txt").exists()) {
            return "roboRIO 2.0";
        }
        return "unknown";
    }

    /** 镜像版本：scs_image_info 或 ni-rt.ini */
    private static String detectRioImage() {
        // roboRIO 2.x
        String scs = readFile("/etc/natinst/share/scs_image_info.txt");
        if (scs != null && !scs.isBlank()) {
            // 文件格式 "VERSION=2026_frc-2.2.0" 之类——取 VERSION 行
            for (String line : scs.split("\\n")) {
                if (line.startsWith("VERSION=")) return line.substring(8).trim();
            }
            return scs.trim().split("\\n")[0];
        }
        // roboRIO 1.x
        String ini = readFile("/etc/natinst/share/ni-rt.ini");
        if (ini != null) {
            for (String line : ini.split("\\n")) {
                if (line.contains("image_version")) {
                    return line.split("=")[1].trim();
                }
            }
        }
        // 兜底:os-release PRETTY_NAME(镜像标识,聊胜于 unknown)
        String osr = readFile("/etc/os-release");
        if (osr != null) {
            for (String line : osr.split("\\n")) {
                if (line.startsWith("PRETTY_NAME=")) return line.substring(12).trim().replace("\"", "");
            }
        }
        return "unknown";
    }

    private static String readFile(String path) {
        try {
            return Files.readString(Path.of(path));
        } catch (Exception e) {
            return null;
        }
    }
}
