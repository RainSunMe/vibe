const COS = require('cos-nodejs-sdk-v5');
const fs = require('fs');
const path = require('path');
const { glob } = require('glob');

// 默认配置
const defaultConfig = {
  SecretId: '',
  Bucket: 'ai-1256486458',
  Region: 'ap-beijing',
};

// 从配置文件读取配置
function loadConfig() {
  const configPath = path.join(__dirname, 'cos-upload-config.json');

  if (fs.existsSync(configPath)) {
    try {
      const fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return { ...defaultConfig, ...fileConfig };
    } catch (error) {
      console.error('读取配置文件失败:', error.message);
      console.log('使用默认配置...');
    }
  }

  return defaultConfig;
}

const config = loadConfig();

// 初始化 COS 客户端
const cos = new COS({
  SecretId: config.SecretId,
  SecretKey: config.SecretKey,
});

// 文件排除模式
const excludePatterns = [
  'node_modules/**',
  '.git/**',
  '*.log',
  '.DS_Store',
  'upload-cos.js',
  '*-upload-config.json',
];

// 递归上传文件夹
async function uploadFolder(localPath, remotePath, options = {}) {
  const {
    exclude = excludePatterns,
    onProgress,
    onFileStart,
    onFileComplete,
    onError
  } = options;

  try {
    // 获取所有文件
    const files = await glob('**/*', {
      cwd: localPath,
      ignore: exclude,
      nodir: true,
      dot: false
    });

    console.log(`\n找到 ${files.length} 个文件需要上传\n`);

    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    // 上传每个文件
    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      const localFilePath = path.join(localPath, filePath);
      const remoteFilePath = path.join(remotePath, filePath).replace(/\\/g, '/');

      try {
        // 检查远程文件是否已存在且大小相同
        const exists = await checkFileExists(remoteFilePath);
        const localStats = fs.statSync(localFilePath);

        if (exists && equalsSize(exists, localStats.size)) {
          console.log(`[${i + 1}/${files.length}] 跳过: ${filePath} (已存在)`);
          skippedCount++;
          continue;
        }

        if (onFileStart) onFileStart(filePath, i + 1, files.length);

        // 上传文件
        const result = await uploadFile(localFilePath, remoteFilePath, (progress) => {
          if (onProgress) onProgress(filePath, progress, i + 1, files.length);
        });

        if (result) {
          if (onFileComplete) onFileComplete(filePath, result);
          console.log(`[${i + 1}/${files.length}] ✓ 完成: ${filePath}`);
          successCount++;
        }
      } catch (error) {
        if (onError) onError(filePath, error);
        console.error(`[${i + 1}/${files.length}] ✗ 失败: ${filePath}`, error.message);
        failedCount++;
      }
    }

    // 输出统计信息
    console.log('\n' + '='.repeat(50));
    console.log('上传完成！统计信息：');
    console.log(`  ✓ 成功: ${successCount} 个`);
    console.log(`  ✗ 失败: ${failedCount} 个`);
    console.log(`  ⊝ 跳过: ${skippedCount} 个`);
    console.log(`  总计: ${files.length} 个`);
    console.log('='.repeat(50));

    return { successCount, failedCount, skippedCount, total: files.length };

  } catch (error) {
    console.error('上传文件夹失败:', error);
    throw error;
  }
}

// 检查远程文件是否存在
async function checkFileExists(remotePath) {
  try {
    const result = await cos.headObject({
      Bucket: config.Bucket,
      Region: config.Region,
      Key: remotePath
    });
    return { exists: true, size: result.headers['content-length'] };
  } catch (error) {
    if (error.statusCode === 404) {
      return { exists: false };
    }
    throw error;
  }
}

// 比较远程文件和本地文件大小
function equalsSize(remoteInfo, localSize) {
  if (!remoteInfo || !remoteInfo.size) return false;
  return parseInt(remoteInfo.size) === localSize;
}

// 上传单个文件
function uploadFile(localPath, remotePath, onProgress) {
  return new Promise((resolve, reject) => {
    cos.uploadFile({
      Bucket: config.Bucket,
      Region: config.Region,
      Key: remotePath,
      FilePath: localPath,
      onProgress: function(progressData) {
        if (onProgress) {
          const percent = Math.round(progressData.percent * 10000) / 100;
          onProgress(percent);
        }
      }
    }, function(err, data) {
      if (err) {
        reject(err);
      } else {
        resolve(data);
      }
    });
  });
}

// 主函数
async function main() {
  console.log('='.repeat(50));
  console.log('腾讯云 COS 上传工具');
  console.log('='.repeat(50));

  // 检查 SecretKey 是否已配置
  if (!config.SecretKey) {
    console.error('\n错误：SecretKey 未配置！');
    console.error('请在 upload-cos.js 文件中填入 SecretKey');
    console.error('\n配置位置：');
    console.log('  SecretKey: \'你的SecretKey\',\n');
    process.exit(1);
  }

  // 获取上传路径
  const localPath = process.argv[2] || '.';
  let remotePath = process.argv[3];

  if (!remotePath) {
    // 如果没有指定远程路径，直接使用本地文件夹名（不添加时间前缀）
    const folderName = path.basename(path.resolve(localPath));
    remotePath = folderName === '.' ? '' : folderName;
  }

  console.log(`\n本地上传路径: ${localPath}`);
  console.log(`远程存储路径: ${remotePath}`);
  console.log(`存储桶: ${config.Bucket}`);
  console.log(`地域: ${config.Region}`);

  // 执行上传
  await uploadFolder(localPath, remotePath, {
    onFileStart: (filePath, current, total) => {
      process.stdout.write(`[${current}/${total}] 上传中: ${filePath}... `);
    },
    onProgress: (filePath, percent, current, total) => {
      // 进度条
      const barLength = 30;
      const filled = Math.round(barLength * percent / 100);
      const bar = '='.repeat(filled) + '-'.repeat(barLength - filled);
      process.stdout.write(`\r[${current}/${total}] ${bar} ${percent}%\x1b[K`);
    },
    onFileComplete: (filePath, result) => {
      console.log(' ');
    }
  });

  console.log(`\n访问地址: https://${config.Bucket}.cos.${config.Region}.myqcloud.com/${remotePath}/`);
}

// 运行主函数
main().catch(error => {
  console.error('\n程序错误:', error);
  process.exit(1);
});
